import { type AppClient, type EntryHash, HoloHashMap, LazyHoloHashMap } from '@holochain/client';
import { type AsyncReadable, alwaysSubscribed, asyncDerived, pipe, sliceAndJoin, toPromise } from '@holochain-open-dev/stores';
import { SynClient, SynStore } from '@holochain-syn/core';
import type { BoardState } from './board';
import { BoardType } from './boardList';

/** A board's document hash, its latest state, and when it was made, in milliseconds. */
export type ActiveBoard = [hash: EntryHash, state: BoardState, createdAt?: number];

/**
 * Where search and getAssetInfo read board states. Both run once per search
 * hit or per search, so the states must stay loaded between calls: reading a
 * board from the DHT takes several zome calls and an Automerge rebuild.
 */
export interface BoardSource {
  /** The latest state of every active board. */
  activeBoards(): Promise<ActiveBoard[]>;
  /** The latest state of one board. */
  boardState(documentHash: EntryHash): Promise<BoardState>;
  /**
   * Calls `onChange` each time the list of active boards or the state of one
   * of them changes, for example when a commit's LinkCreated signal moves a
   * board's tip. Returns the function that stops watching.
   */
  watchActive(onChange: () => void): () => void;
}

/** Calls `onChange` for each complete value of `store`. */
export function watchComplete(store: AsyncReadable<unknown>, onChange: () => void): () => void {
  return store.subscribe((v) => {
    if (v.status === 'complete') onChange();
  });
}

const ZOME_NAME = 'syn';

const createdTimes = new WeakMap<SynStore, HoloHashMap<EntryHash, number>>();

/**
 * Adds to each board when its document was made. One zome call per board, the
 * first time only. A board whose record does not load keeps its place without
 * a time: docStore.record is not used because it retries for seconds.
 */
export function withCreatedAt(
  synStore: SynStore,
  boards: Array<[EntryHash, BoardState]>,
): Promise<ActiveBoard[]> {
  let times = createdTimes.get(synStore);
  if (!times) {
    times = new HoloHashMap();
    createdTimes.set(synStore, times);
  }
  return Promise.all(
    boards.map(async ([hash, state]): Promise<ActiveBoard> => {
      if (!times.has(hash)) {
        try {
          const record = await synStore.client.getDocument(hash);
          // EntryRecord converts the action's timestamp to milliseconds.
          if (record) times.set(hash, record.action.header.timestamp);
        } catch (e) {
          console.warn('Could not read when a board was made', e);
        }
      }
      return [hash, state, times.get(hash)];
    }),
  );
}

/** The source of the main view in this window, for the base cell. */
let mainSource: BoardSource | undefined;

/**
 * Called by the main view with its board list. Its board states stay
 * subscribed, and the open board's state comes from its live session.
 */
export function setMainBoardSource(source: BoardSource | undefined) {
  mainSource = source;
}

/** A source of its own, for a window without the main view. */
function ownSource(appletClient: AppClient, roleName: string): BoardSource {
  const synStore = new SynStore(new SynClient(appletClient, roleName, ZOME_NAME), true);
  const activeHashes = alwaysSubscribed(
    asyncDerived(synStore.documentsByTag.get(BoardType.active), (x) => Array.from(x.keys()) as EntryHash[]),
  );
  const states = new LazyHoloHashMap<EntryHash, AsyncReadable<BoardState>>((documentHash) => {
    const docStore = synStore.documents.get(documentHash);
    return alwaysSubscribed(
      pipe(
        docStore.allWorkspaces,
        (workspaces) => docStore.workspaces.get(Array.from(workspaces.keys())[0] as EntryHash).latestState,
      ),
    ) as AsyncReadable<BoardState>;
  });
  const all = pipe(activeHashes, (hashes) => sliceAndJoin(states, hashes, { errors: 'filter_out' }));
  return {
    watchActive: (onChange) => watchComplete(all, onChange),
    async activeBoards() {
      const hashes = await toPromise(activeHashes);
      const found = await toPromise(sliceAndJoin(states, hashes, { errors: 'filter_out' }));
      return withCreatedAt(synStore, Array.from(found.entries()));
    },
    boardState: (documentHash) => toPromise(states.get(documentHash)),
  };
}

const ownSources = new WeakMap<AppClient, Map<string, BoardSource>>();

/** The board source for `roleName`: the main view's for the base cell when there is one. */
export function boardSource(appletClient: AppClient, roleName: string, baseRoleName: string): BoardSource {
  if (mainSource && roleName === baseRoleName) return mainSource;
  let byRole = ownSources.get(appletClient);
  if (!byRole) {
    byRole = new Map();
    ownSources.set(appletClient, byRole);
  }
  let source = byRole.get(roleName);
  if (!source) {
    source = ownSource(appletClient, roleName);
    byRole.set(roleName, source);
  }
  return source;
}
