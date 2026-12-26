import { decodeHashFromBase64 } from '@holochain/client';
import { ProfilesStore } from '@holochain-open-dev/profiles';
import { v1 as uuidv1 } from 'uuid';
import { type BoardDelta, type BoardState, type Card, CategoryDef, Group, LabelDef, newFeedKey } from '../ui/src/board';
import type { ColumnStatus } from '../ui/src/columnStatus';
import { KanDoStore } from '../ui/src/stores/kando';

// Runs in the page, through Vite. The Syn packages do not load in Playwright's node, so
// the specs make their boards here, with the UI's own code.

export interface NewCard {
  title: string;
  /** The name of its column. */
  column: string;
  description?: string;
  comment?: string;
  checklist?: { title: string; items: string[] };
  category?: string;
  label?: string;
  /** `me`, or a key in base64. No one by default. */
  assigned?: string[];
  /** The key of the person who made it. Me by default. */
  creator?: string;
}

export interface NewBoard {
  name: string;
  columns: { name: string; status?: ColumnStatus }[];
  cards?: NewCard[];
  categories?: { name: string; color: string }[];
  labels?: { emoji: string; name: string }[];
}

export interface MadeBoard {
  /** For the tests' WALs: standard base64, not Holochain's. */
  hrl: [string, string];
  /** The id of each card, by title. */
  cards: Record<string, string>;
  /** The id of each column, by name. */
  columns: Record<string, string>;
  me: string;
}

const b64 = (hash: Uint8Array) => btoa(String.fromCharCode(...hash));

function newStore() {
  const { appletClient, profilesClient } = (window as any).__WEAVE_RENDER_INFO__;
  // An embedded store sends no notifications and does not become the source that search reads.
  return new KanDoStore({ client: appletClient } as any, new ProfilesStore(profilesClient), appletClient.cachedAppInfo.cell_info.kando[0].value.cell_id[0], 'kando', true);
}

export async function makeBoard(b: NewBoard): Promise<MadeBoard> {
  const store = newStore();
  const me = store.myAgentPubKeyB64;
  const groups = b.columns.map((c) => Object.assign(new Group(c.name), c.status ? { status: c.status } : {}));
  const categoryDefs = (b.categories ?? []).map((c) => new CategoryDef(c.name, c.color));
  const labelDefs = (b.labels ?? []).map((l) => new LabelDef(l.emoji, l.name));
  // As NewBoardDialog makes it, and then as EditBoardDialog and KanDoPane change it.
  const state: Partial<BoardState> = {
    name: b.name, groups: [], labelDefs: [], categoryDefs: [], props: { bgUrl: '', attachments: [] }, status: '',
    feed: { [newFeedKey(me)]: { delta: { type: 'create', name: b.name }, context: null } },
  };
  const board = await store.boardList.makeBoard(state);
  await board.join();
  const change = async (deltas: BoardDelta[]) => {
    board.requestChanges(deltas);
    // The feed has one entry for each millisecond.
    await new Promise((done) => setTimeout(done, 2));
  };
  await change([{ type: 'set-groups', groups }]);
  if (labelDefs.length) await change([{ type: 'set-label-defs', labelDefs }]);
  if (categoryDefs.length) await change([{ type: 'set-category-defs', categoryDefs }]);

  const cards: Record<string, string> = {};
  // A new card goes to the top of its column, so add them from the last to the first.
  for (const c of [...(b.cards ?? [])].reverse()) {
    const card: Card = {
      id: uuidv1(),
      creator: c.creator ?? me,
      comments: {},
      checklists: {},
      props: {
        title: c.title,
        description: c.description ?? '',
        category: categoryDefs.find((d) => d.name === c.category)?.type ?? '',
        agents: (c.assigned ?? []).map((a) => (a === 'me' ? me : a)),
        labels: labelDefs.filter((d) => d.toolTip === c.label).map((d) => d.type),
        attachments: [],
      },
    };
    cards[c.title] = card.id;
    await change([{ type: 'add-card', group: groups.find((g) => g.name === c.column)!.id, value: card }]);
    if (c.comment) {
      await change([{ type: 'add-card-comment', id: card.id, comment: { id: uuidv1(), agent: me, text: c.comment, timestamp: Date.now() } }]);
    }
    if (c.checklist) {
      const items = c.checklist.items.map((text, i) => ({ text, checked: i === 0 }));
      await change([{ type: 'add-card-checklist', id: card.id, checklist: { id: uuidv1(), title: c.checklist.title, items, order: 0, timestamp: Date.now() } }]);
    }
  }
  await board.commitChanges();
  await board.leave();
  return {
    hrl: [b64(store.dnaHash), b64(board.hash)],
    cards,
    columns: Object.fromEntries(groups.map((g) => [g.name, g.id])),
    me,
  };
}

/** Archives a board, as its own menu does. */
export async function archiveBoard(hash: string) {
  const store = newStore();
  const board = decodeHashFromBase64('u' + hash.replace(/\+/g, '-').replace(/\//g, '_'));
  await store.boardList.setActiveBoard(board);
  await store.boardList.archiveBoard(board);
}

