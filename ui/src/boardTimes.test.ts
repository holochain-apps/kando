import { v1 as uuidv1, v4 as uuidv4 } from 'uuid';
import { describe, expect, it } from 'vitest';
import type { BoardState } from './board';
import { boardTimes, uuidTime } from './boardTimes';

const card = (id: string, more: object = {}) =>
  ({ id, props: { title: 't', description: '' }, comments: {}, checklists: {}, ...more }) as any;

const state = (extra: object) => ({ name: 'B', groups: [], cards: [], grouping: {}, feed: {}, ...extra }) as unknown as BoardState;

describe('uuidTime', () => {
  it('reads the time of a v1 uuid', () => {
    const msecs = Date.UTC(2026, 11, 14, 12, 30, 15, 123);
    expect(uuidTime(uuidv1({ msecs }))).toBe(msecs);
  });

  it('knows no time for other ids', () => {
    expect(uuidTime(uuidv4())).toBeUndefined();
    expect(uuidTime('_')).toBeUndefined();
  });
});

describe('boardTimes', () => {
  it('takes the newest feed item about each card', () => {
    const s = state({
      cards: [card('c1'), card('c2'), card('c3')],
      feed: {
        'uA.1000': { delta: { type: 'add-card', value: { id: 'c1' }, group: 'g1' } },
        'uB.3000': { delta: { type: 'update-card-props', id: 'c1', props: {} } },
        'uA.2000': { delta: { type: 'convert-checklist-item', id: 'c1', card: { id: 'c2' } } },
        'uA.4000': { delta: { type: 'set-name', name: 'B' } },
      },
    });
    const times = boardTimes(s);
    expect(s.cards.map((c) => times.card(c))).toEqual([3000, 2000, undefined]);
    expect(times.board).toBe(4000);
  });

  it('uses the creation time of a card with no feed item', () => {
    const c = card(uuidv1({ msecs: 5_000_000 }));
    expect(boardTimes(state({ cards: [c] })).card(c)).toBe(5_000_000);
  });

  it('counts a column as changed when its cards change or move into it', () => {
    const groups = [{ id: 'g1', name: 'a' }, { id: 'g2', name: 'b' }, { id: 'g3', name: 'c' }] as any;
    const times = boardTimes(state({
      groups,
      cards: [card('c1')],
      grouping: { g1: ['c1'], g2: [], g3: [] },
      feed: {
        'uA.1000': { delta: { type: 'update-card-group', id: 'c9', group: 'g2' } },
        'uA.2000': { delta: { type: 'set-card-agents', id: 'c1', agents: [] } },
      },
    }));
    expect(groups.map((g: any) => times.column(g))).toEqual([2000, 1000, undefined]);
  });

  it('uses when the board was made if nothing is newer', () => {
    expect(boardTimes(state({}), 9000).board).toBe(9000);
    expect(boardTimes(state({ feed: undefined }), undefined).board).toBeUndefined();
  });
});
