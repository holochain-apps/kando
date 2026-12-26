import { describe, expect, it } from 'vitest';
import type { BoardState, FeedItem } from './board';
import {
  buildNotifications,
  cardIdOf,
  classify,
  DEFAULT_LEVELS,
  levelOf,
  migrateOldSettings,
  PRESETS,
  presetOf,
  readLevels,
  settingKey,
} from './notifications';
import { loadBoardMode, loadLevels, saveBoardMode } from './notificationSettings';

// Columns: backlog, next (set), two active ones, done.
const state = {
  name: 'Plans',
  groups: [
    { id: '_', name: '' },
    { id: 'back', name: 'Backlog' },
    { id: 'next', name: 'Up next', status: 'next' },
    { id: 'doing', name: 'Doing' },
    { id: 'review', name: 'Review' },
    { id: 'done', name: 'Done' },
  ],
  grouping: { _: [], back: ['theirs'], next: [], doing: ['mine', 'assigned'], review: [], done: ['old'] },
  cards: [
    { id: 'mine', creator: 'me', props: { title: 'My card', agents: [] } },
    { id: 'theirs', creator: 'bob', props: { title: 'Their card', agents: ['bob'] } },
    { id: 'assigned', creator: 'bob', props: { title: 'Given to me', agents: ['me'] } },
    { id: 'handed', creator: 'me', props: { title: 'Handed on', agents: ['bob'] } },
    { id: 'old', creator: 'me', props: { title: 'Old', agents: [] } },
  ],
} as unknown as BoardState;

const item = (author: string, delta: any, context: any = {}, t = 1000): FeedItem => ({
  author,
  timestamp: new Date(t),
  content: { delta, context },
});

const move = (id: string, group: string, from?: string) =>
  item('bob', { type: 'update-card-group', id, group, index: 0 }, from ? { from } : {});

describe('classify', () => {
  it('ignores my own changes', () => {
    expect(classify('me', state, item('me', { type: 'add-card-comment', id: 'mine' }))).toBeUndefined();
  });

  it('names a move by the status it moves into', () => {
    expect(classify('me', state, move('mine', 'next', 'back'))).toEqual({ event: 'toNext', scope: 'my' });
    expect(classify('me', state, move('mine', 'doing', 'next'))).toEqual({ event: 'toActive', scope: 'my' });
    expect(classify('me', state, move('theirs', 'done', 'doing'))).toEqual({ event: 'toDone', scope: 'other' });
    expect(classify('me', state, move('mine', 'back', 'doing'))).toEqual({ event: 'toBacklog', scope: 'my' });
  });

  it('ignores a move between columns of the same status, and into the archive', () => {
    expect(classify('me', state, move('mine', 'review', 'doing'))).toBeUndefined();
    expect(classify('me', state, move('mine', '_', 'doing'))).toBeUndefined();
  });

  it('counts a move without a known source', () => {
    expect(classify('me', state, move('mine', 'review'))).toEqual({ event: 'toActive', scope: 'my' });
  });

  it('a card I made and handed on is not mine', () => {
    expect(classify('me', state, move('handed', 'doing', 'back'))?.scope).toBe('other');
  });

  it('tells assigned from unassigned', () => {
    const agents = (to: string[], before?: string[]) =>
      item('bob', { type: 'set-card-agents', id: 'theirs', agents: to }, before ? { before } : {});
    expect(classify('me', state, agents(['bob', 'me'], ['bob']))).toEqual({ event: 'assigned', scope: 'my' });
    expect(classify('me', state, agents(['bob'], ['bob', 'me']))).toEqual({ event: 'unassigned', scope: 'my' });
    expect(classify('me', state, agents(['bob', 'me'], ['me']))).toBeUndefined();
    expect(classify('me', state, agents(['carol'], ['bob']))).toBeUndefined();
    expect(classify('me', state, agents(['me']))).toEqual({ event: 'assigned', scope: 'my' });
  });

  it('a new card assigned to me is an assignment', () => {
    const add = (agents: string[]) => item('bob', { type: 'add-card', group: 'back', value: { id: 'theirs', props: { agents } } });
    expect(classify('me', state, add(['me']))).toEqual({ event: 'assigned', scope: 'my' });
    expect(classify('me', state, add([]))).toEqual({ event: 'newCard', scope: 'other' });
  });

  it('splits comments by the status of the card', () => {
    expect(classify('me', state, item('bob', { type: 'add-card-comment', id: 'mine' }))).toEqual({ event: 'commentActive', scope: 'my' });
    expect(classify('me', state, item('bob', { type: 'add-card-comment', id: 'old' }))).toEqual({ event: 'commentIdle', scope: 'my' });
    expect(classify('me', state, item('bob', { type: 'add-card-comment', id: 'gone' }))).toBeUndefined();
  });
});

describe('levels', () => {
  it('default to Only what needs me', () => {
    expect(presetOf(DEFAULT_LEVELS)).toBe('needsMe');
    expect(levelOf('me', state, move('mine', 'doing', 'back'), DEFAULT_LEVELS)).toBe('alert');
    expect(levelOf('me', state, move('mine', 'done', 'doing'), DEFAULT_LEVELS)).toBe('feed');
    expect(levelOf('me', state, move('theirs', 'doing', 'back'), DEFAULT_LEVELS)).toBe('off');
  });

  it('a board mode mutes, or keeps only my cards', () => {
    const everything = PRESETS.find((p) => p.id === 'everything')!.levels;
    expect(levelOf('me', state, move('theirs', 'doing', 'back'), everything, 'mine')).toBe('off');
    expect(levelOf('me', state, move('mine', 'doing', 'back'), everything, 'mine')).toBe('alert');
    expect(levelOf('me', state, move('mine', 'doing', 'back'), everything, 'muted')).toBe('off');
  });

  it('a changed level is custom', () => {
    expect(presetOf({ ...DEFAULT_LEVELS, [settingKey('edit', 'my')]: 'alert' })).toBeUndefined();
  });

  it('reads saved levels over the defaults', () => {
    const lv = readLevels({ [settingKey('edit', 'my')]: 'off', bogus: 'alert', [settingKey('toDone', 'my')]: 'loud' });
    expect(lv[settingKey('edit', 'my')]).toBe('off');
    expect(lv[settingKey('toDone', 'my')]).toBe('feed');
    expect(lv.bogus).toBeUndefined();
  });

  it('carries old settings over', () => {
    const lv = migrateOldSettings({ moveMy: 'low', commentAny: 'medium', assignedToMe: '' });
    expect(lv[settingKey('toActive', 'my')]).toBe('feed');
    expect(lv[settingKey('toDone', 'my')]).toBe('feed');
    expect(lv[settingKey('commentIdle', 'other')]).toBe('dot');
    expect(lv[settingKey('assigned', 'my')]).toBe('off');
    expect(lv[settingKey('newBoard', 'all')]).toBe(DEFAULT_LEVELS[settingKey('newBoard', 'all')]);
  });
});

describe('notificationSettings storage', () => {
  function memory() {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }

  it('migrates old settings once and then keeps the new ones', () => {
    const st = memory();
    st.m.set('notifications', JSON.stringify({ moveMy: '' }));
    expect(loadLevels(st)[settingKey('toActive', 'my')]).toBe('off');
    st.m.set('notifications', JSON.stringify({ moveMy: 'high' }));
    expect(loadLevels(st)[settingKey('toActive', 'my')]).toBe('off');
  });

  it('keeps a board mode', () => {
    const st = memory();
    expect(loadBoardMode(st, 'b')).toBe('normal');
    saveBoardMode(st, 'b', 'muted');
    expect(loadBoardMode(st, 'b')).toBe('muted');
  });
});

describe('cardIdOf', () => {
  it('finds the card of a change', () => {
    expect(cardIdOf(item('bob', { type: 'add-card', value: { id: 'c1' } }))).toBe('c1');
    expect(cardIdOf(item('bob', { type: 'add-card-comment', id: 'c2' }))).toBe('c2');
    expect(cardIdOf(item('bob', { type: 'set-group-order', id: 'g1', order: [] }))).toBeUndefined();
  });
});

describe('buildNotifications', () => {
  const dna = new Uint8Array([1]);
  const board = new Uint8Array([2]);
  const names: Record<string, string> = { bob: 'Bob', carol: 'Carol' };

  async function build(items: FeedItem[], seen = new Map<string, number>()) {
    const notes = await buildNotifications({
      me: 'me',
      dnaHash: dna,
      boardHash: board,
      state,
      items,
      levels: DEFAULT_LEVELS,
      seen: (k) => seen.has(k),
      markSeen: (k, t) => seen.set(k, t),
      describe: (_s, i) => `did ${i.content.delta.type}`,
      nameOf: async (a) => names[a] ?? a,
    });
    return { notes, seen };
  }

  it('makes one notification per author and card, at the highest level', async () => {
    const { notes, seen } = await build([
      item('bob', { type: 'update-card-props', id: 'mine' }, {}, 1),
      item('bob', { type: 'update-card-group', id: 'mine', group: 'doing', index: 0 }, { from: 'back' }, 2),
      item('bob', { type: 'set-checklist-item-state', id: 'mine' }, {}, 3),
      item('me', { type: 'update-card-props', id: 'mine' }, {}, 4),
    ]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      title: 'Plans: My card',
      body: 'Bob did update-card-group (and 2 more changes)',
      urgency: 'high',
      aboutWal: { hrl: [dna, board], context: 'mine' },
      timestamp: 3,
    });
    expect(seen.size).toBe(4);
  });

  it('names the assignees, and you for me', async () => {
    const { notes } = await build([
      item('bob', { type: 'set-card-agents', id: 'theirs', agents: ['me', 'carol'] }, { before: ['bob'] }),
    ]);
    expect(notes[0].body).toBe('Bob did set-card-agents to you, Carol');
  });

  it('skips items already seen and changes that are off', async () => {
    const { notes } = await build(
      [item('bob', { type: 'create', name: 'Plans' }, {}, 5), item('bob', { type: 'add-card-comment', id: 'mine' }, {}, 6)],
      new Map([['bob.6', 6]]),
    );
    expect(notes.map((n) => [n.title, n.urgency, n.aboutWal.context])).toEqual([['Plans', 'low', '']]);
  });
});
