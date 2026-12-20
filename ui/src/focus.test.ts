import { describe, expect, it } from 'vitest';
import type { BoardState } from './board';
import { columnStatuses, defaultStatus } from './columnStatus';
import { focusBoards, focusItems, moveItem, orderItems, shownGroupIds, visibleItems, type FocusGroup } from './focus';

const dna = new Uint8Array([132, 45, 36, ...new Array(36).fill(1)]);
const dna2 = new Uint8Array([132, 45, 36, ...new Array(36).fill(2)]);
const hash = (n: number) => new Uint8Array([132, 33, 36, ...new Array(36).fill(n)]);

function card(id: string, agents: string[], category = '', creator = 'someone') {
  return { id, creator, props: { title: `T ${id}`, description: '', agents, category, labels: [], attachments: [] }, comments: {}, checklists: {} };
}

function board(name: string, columns: Array<{ id: string; name: string; status?: string; cards: any[] }>): BoardState {
  return {
    name,
    groups: [{ id: '_', name: '' }, ...columns.map(({ id, name, status }) => (status ? { id, name, status } : { id, name }))],
    grouping: Object.fromEntries([['_', []], ...columns.map((c) => [c.id, c.cards.map((x) => x.id)])]),
    cards: columns.flatMap((c) => c.cards),
    categoryDefs: [{ type: 'cat', name: 'Cat', color: '#f00' }],
  } as unknown as BoardState;
}

const group = (id: string, boards: BoardState[], me = 'me', cellDna = dna): FocusGroup => ({
  id,
  name: `Group ${id}`,
  me,
  cells: [{ dnaHash: cellDna, name: '', boards: boards.map((b, i) => [hash(i + 1), b]) }],
});

describe('column statuses', () => {
  it('defaults: one active; two active and done; more backlog, active, done', () => {
    expect([0].map((i) => defaultStatus(i, 1))).toEqual(['active']);
    expect([0, 1].map((i) => defaultStatus(i, 2))).toEqual(['active', 'done']);
    expect([0, 1, 2, 3].map((i) => defaultStatus(i, 4))).toEqual(['backlog', 'active', 'active', 'done']);
  });

  it('skips the archive column and keeps a set status', () => {
    const s = columnStatuses([{ id: '_' }, { id: 'a' }, { id: 'b', status: 'next' }, { id: 'c' }]);
    expect([...s.entries()]).toEqual([
      ['a', 'backlog'],
      ['b', 'next'],
      ['c', 'done'],
    ]);
  });

  it('ignores an unknown status', () => {
    const s = columnStatuses([{ id: 'a', status: 'bogus' as any }]);
    expect(s.get('a')).toBe('active');
  });
});

describe('focusItems', () => {
  const b = board('Plans', [
    { id: 'back', name: 'Backlog', cards: [card('c1', ['me'])] },
    { id: 'next', name: 'Up', status: 'next', cards: [card('c2', ['me']), card('c3', ['other'])] },
    { id: 'doing', name: 'Doing', cards: [card('c4', ['other', 'me'], 'cat')] },
    { id: 'done', name: 'Done', cards: [card('c5', ['me'])] },
  ]);

  it('keeps my cards in Next and Active columns, in column order', () => {
    const items = focusItems([group('g1', [b])]);
    expect(items.map((i) => [i.cardId, i.status, i.columnName])).toEqual([
      ['c2', 'next', 'Up'],
      ['c4', 'active', 'Doing'],
    ]);
    expect(items[1].color).toBe('#f00');
    expect(items[0].color).toBeUndefined();
    expect(items[0].wal).toEqual({ hrl: [dna, hash(1)], context: 'c2' });
  });

  it('counts a card I made that no one is assigned to, but not one made by another', () => {
    const b2 = board('Solo', [
      { id: 'doing', name: 'Doing', cards: [card('m1', [], '', 'me'), card('m2', [], '', 'other'), card('m3', ['other'], '', 'me')] },
    ]);
    expect(focusItems([group('g1', [b2])]).map((i) => i.cardId)).toEqual(['m1']);
  });

  it('uses the key of the person in each group', () => {
    expect(focusItems([group('g1', [b], 'other')]).map((i) => i.cardId)).toEqual(['c3', 'c4']);
  });

  it('keeps the same board in two cells apart', () => {
    const g: FocusGroup = {
      id: 'g',
      name: 'G',
      me: 'me',
      cells: [
        { dnaHash: dna, name: 'A', boards: [[hash(1), b]] },
        { dnaHash: dna2, name: 'B', boards: [[hash(1), b]] },
      ],
    };
    const items = focusItems([g]);
    expect(new Set(items.map((i) => i.key)).size).toBe(4);
    expect(items.map((i) => i.boardName)).toEqual(['A · Plans', 'A · Plans', 'B · Plans', 'B · Plans']);
    expect(focusBoards([g]).map((x) => x.name)).toEqual(['A · Plans', 'B · Plans']);
  });

  it('skips a board without state', () => {
    const g = group('g1', [b]);
    g.cells[0].boards.push([hash(9), undefined as any]);
    expect(focusItems([g])).toHaveLength(2);
    expect(focusBoards([g])).toHaveLength(1);
  });
});

describe('filter and order', () => {
  const b1 = board('One', [{ id: 'x', name: 'Doing', cards: [card('a', ['me']), card('b', ['me'])] }]);
  const b2 = board('Two', [{ id: 'y', name: 'Doing', cards: [card('c', ['me'])] }]);
  const all = focusItems([group('g1', [b1, b2]), group('g2', [b2], 'me', dna2)]);

  it('hides groups and boards', () => {
    expect(visibleItems(all, { groups: ['g2'], boards: [] }).map((i) => i.cardId)).toEqual(['a', 'b', 'c']);
    const boardKey = all[0].boardKey;
    expect(visibleItems(all, { groups: [], boards: [boardKey] }).map((i) => i.cardId)).toEqual(['c', 'c']);
  });

  it('puts ordered items first, then the rest in their own order', () => {
    const order = [all[2].key, all[0].key];
    expect(orderItems(all, order).map((i) => i.key)).toEqual([all[2].key, all[0].key, all[1].key, all[3].key]);
  });

  it('moves an item before another and drops keys of items that left', () => {
    const shown = all.slice(0, 3);
    const order = moveItem(all, ['gone', all[3].key], shown, all[2].key, all[0].key);
    expect(order).toEqual([all[2].key, all[0].key, all[1].key, all[3].key]);
    expect(moveItem(all, [], shown, all[0].key, undefined)).toEqual([all[1].key, all[2].key, all[0].key, all[3].key]);
  });

  it('reports all groups to Moss until one is hidden', () => {
    expect(shownGroupIds(['g1', 'g2'], { groups: [], boards: ['x'] })).toBeUndefined();
    expect(shownGroupIds(['g1', 'g2'], { groups: ['g2'], boards: [] })).toEqual(['g1']);
    const boards = [
      { key: 'a', name: 'A', groupId: 'g1' },
      { key: 'b', name: 'B', groupId: 'g1' },
      { key: 'c', name: 'C', groupId: 'g2' },
    ];
    // Every board of g1 unticked: g1 is not shown.
    expect(shownGroupIds(['g1', 'g2', 'g3'], { groups: [], boards: ['a', 'b'] }, boards)).toEqual(['g2', 'g3']);
    // One board of g1 still shown, and g3 has no boards: all shown.
    expect(shownGroupIds(['g1', 'g2', 'g3'], { groups: [], boards: ['a'] }, boards)).toBeUndefined();
  });
});
