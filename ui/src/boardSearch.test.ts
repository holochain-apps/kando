import { describe, expect, it } from 'vitest';
import type { BoardState } from './board';
import { searchBoards } from './boardSearch';

const dna = new Uint8Array([1]);
const icons = { board: 'b', card: 'c', column: 'col' };
const options = { limit: 50, maxMatchesPerHit: 5 };

function board(name: string, extra: Partial<BoardState> = {}): BoardState {
  return { name, groups: [], cards: [], ...extra } as unknown as BoardState;
}

function card(id: string, title: string, description = '', more: object = {}) {
  return { id, props: { title, description }, comments: {}, checklists: {}, ...more } as any;
}

describe('searchBoards', () => {
  it('returns nothing for an empty query', () => {
    expect(searchBoards([[new Uint8Array([9]), board('Plans')]], '', options, dna, icons)).toEqual([]);
  });

  it('finds boards, cards and columns by name, name hits first', () => {
    const h = new Uint8Array([9]);
    const state = board('Roadmap', {
      groups: [{ id: 'g1', name: 'Road work' }, { id: '_', name: 'Archived road' }] as any,
      cards: [card('c1', 'Other', 'the road ahead'), card('c2', 'Road trip')],
    });
    const hits = searchBoards([[h, state]], 'ROAD', options, dna, icons);
    expect(hits.map((x) => [x.wal.context, x.assetInfo.name])).toEqual([
      [undefined, 'Roadmap'],
      ['c2', 'Roadmap: Road trip'],
      ['group:g1', 'Roadmap: Road work'],
      ['c1', 'Roadmap: Other'],
    ]);
    expect(hits[0].wal.hrl).toEqual([dna, h]);
    expect(hits[0].matches).toEqual([
      { label: 'Board', snippet: { before: '', match: 'Road', after: 'map' } },
    ]);
    expect(hits[1].matches!.map((m) => m.label)).toEqual(['Title']);
    expect(hits[2].matches!.map((m) => m.label)).toEqual(['Column']);
    expect(hits[3].matches).toEqual([
      { label: 'Description', snippet: { before: 'the ', match: 'road', after: ' ahead' } },
    ]);
  });

  it('finds comments and checklists, ignoring case, and counts matches past the limit', () => {
    const c = card('c1', 'Card', 'x', {
      comments: { a: { text: 'See the Plan' }, b: { text: 'plan B' } },
      checklists: { k: { title: 'Plan steps', items: [{ text: 'plan it', checked: false }] } },
    });
    const [hit] = searchBoards([[new Uint8Array([9]), board('B', { cards: [c] })]], 'plan', { limit: 5, maxMatchesPerHit: 2 }, dna, icons);
    expect(hit.matches!.map((m) => [m.label, m.snippet.match])).toEqual([
      ['Comment', 'Plan'],
      ['Comment', 'plan'],
    ]);
    expect(hit.matchCount).toBe(4);
  });

  it('counts the title with the other matches', () => {
    const c = card('c1', 'Fish tank', 'feed the fish', { comments: { a: { text: 'fish!' } } });
    const [hit] = searchBoards([[new Uint8Array([9]), board('B', { cards: [c] })]], 'fish', { limit: 5, maxMatchesPerHit: 1 }, dna, icons);
    expect(hit.matches!.map((m) => [m.label, m.snippet.match])).toEqual([['Title', 'Fish']]);
    expect(hit.matchCount).toBe(3);
  });

  it('marks cut text with an ellipsis', () => {
    const long = `${'a'.repeat(50)} needle ${'b'.repeat(50)}`;
    const [hit] = searchBoards([[new Uint8Array([9]), board('B', { cards: [card('c1', 'T', long)] })]], 'needle', options, dna, icons);
    const s = hit.matches![0].snippet;
    expect(s.before.startsWith('…')).toBe(true);
    expect(s.after.endsWith('…')).toBe(true);
  });

  it('keeps at most limit hits and no matches when maxMatchesPerHit is 0', () => {
    const cards = [card('c1', 'T', 'zz'), card('c2', 'T', 'zz'), card('c3', 'T', 'zz')];
    const hits = searchBoards([[new Uint8Array([9]), board('B', { cards })]], 'zz', { limit: 2, maxMatchesPerHit: 0 }, dna, icons);
    expect(hits.length).toBe(2);
    expect(hits[0].matches).toBeUndefined();
    expect(hits[0].matchCount).toBeUndefined();
  });

  it('sorts hits by their last change and cuts the oldest ones', () => {
    const at = (time: number) => ({ comments: { a: { text: 'x', timestamp: time } } });
    const cards = [card('c1', 'zz old', '', at(1000)), card('c2', 'zz none'), card('c3', 'T', 'zz', at(3000)), card('c4', 'zz', '', at(2000))];
    const boards: any = [[new Uint8Array([9]), board('B', { cards })]];
    const all = searchBoards(boards, 'zz', options, dna, icons);
    expect(all.map((h) => [h.wal.context, h.lastModified])).toEqual([
      ['c3', 3000],
      ['c4', 2000],
      ['c1', 1000],
      ['c2', undefined],
    ]);
    expect(all[3]).not.toHaveProperty('lastModified');
    expect(searchBoards(boards, 'zz', { ...options, limit: 1 }, dna, icons).map((h) => h.wal.context)).toEqual(['c3']);
  });

  it('gives comment and checklist matches their own time', () => {
    const c = card('c1', 'plan', '', {
      comments: { a: { text: 'plan', timestamp: 5000 } },
      checklists: { k: { title: 'plan', items: [{ text: 'plan', checked: false }], timestamp: 6000 } },
    });
    const [hit] = searchBoards([[new Uint8Array([9]), board('B', { cards: [c] })]], 'plan', options, dna, icons);
    expect(hit.matches!.map((m) => [m.label, m.timestamp])).toEqual([
      ['Title', undefined],
      ['Comment', 5000],
      ['Checklist', 6000],
      ['Checklist', 6000],
    ]);
    expect(hit.lastModified).toBe(6000);
  });

  it('passes on when the board was made', () => {
    const [hit] = searchBoards([[new Uint8Array([9]), board('Plans'), 7000]], 'plans', options, dna, icons);
    expect(hit.lastModified).toBe(7000);
  });
});
