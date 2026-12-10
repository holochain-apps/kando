import { type AppClient, type EntryHash, LazyHoloHashMap } from '@holochain/client';
import { type AsyncReadable, alwaysSubscribed, asyncDerived, pipe, sliceAndJoin, toPromise } from '@holochain-open-dev/stores';
import { SynClient, SynStore } from '@holochain-syn/core';
import type { BoardState } from './board';
import { BoardType } from './boardList';

/**
 * Where search and getAssetInfo read board states. Both run once per search
 * hit or per search, so the states must stay loaded between calls: reading a
 * board from the DHT takes several zome calls and an Automerge rebuild.
 */
export interface BoardSource {
  /** The latest state of every active board. */
  activeBoards(): Promise<Array<[EntryHash, BoardState]>>;
  /** The latest state of one board. */
  boardState(documentHash: EntryHash): Promise<BoardState>;
}

const ZOME_NAME = 'syn';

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
  return {
    async activeBoards() {
      const hashes = await toPromise(activeHashes);
      const found = await toPromise(sliceAndJoin(states, hashes, { errors: 'filter_out' }));
      return Array.from(found.entries());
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
