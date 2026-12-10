import type { DnaHash, EntryHash } from '@holochain/client';
import type { AssetInfo, SearchHit, SearchMatch, SearchOptions, SearchSnippet, WAL } from '@theweave/api';
import type { BoardState } from './board';
import { columnContext } from './walContext';

/** board.ts `UngroupedId`, the archive column. Not imported: board.ts loads syn. */
const UNGROUPED_ID = '_';

/** The characters of text that a snippet keeps on each side of a match. */
const RADIUS = 40;

export type SearchIcons = { board: string; card: string; column: string };

/** Every place where `q` (already lower case) occurs in `text`, ignoring case. */
function snippetsIn(text: string, q: string): SearchSnippet[] {
  const lower = text.toLowerCase();
  const found: SearchSnippet[] = [];
  for (let start = lower.indexOf(q); start >= 0; start = lower.indexOf(q, start + q.length)) {
    const end = start + q.length;
    const before = text.slice(Math.max(0, start - RADIUS), start);
    const after = text.slice(end, end + RADIUS);
    found.push({
      before: start > RADIUS ? `…${before}` : before,
      match: text.slice(start, end),
      after: end + RADIUS < text.length ? `${after}…` : after,
    });
  }
  return found;
}

function matchesIn(text: string, q: string, label: string): SearchMatch[] {
  return snippetsIn(text, q).map((snippet) => ({ snippet, label }));
}

type Found = { hit: SearchHit; rank: number; order: number };

/**
 * The boards, cards and columns that match `query`, as Moss search hits, best
 * first: boards, cards and columns whose name matches, then cards whose
 * description, comments or checklists match. Every hit holds the places in
 * its text where the query occurs, the name or title first, so the match
 * count covers every occurrence. Its WAL points at the card, so Moss opens
 * the card itself and the matches need no `openContext`.
 */
export function searchBoards(
  boards: Array<[EntryHash, BoardState]>,
  query: string,
  options: SearchOptions,
  dnaHash: DnaHash,
  icons: SearchIcons,
): SearchHit[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const found: Found[] = [];
  const add = (wal: WAL, assetInfo: AssetInfo, rank: number, matches: SearchMatch[] = []) => {
    const hit: SearchHit = { wal, assetInfo };
    if (matches.length && options.maxMatchesPerHit > 0) {
      hit.matches = matches.slice(0, options.maxMatchesPerHit);
    }
    if (hit.matches && matches.length > hit.matches.length) hit.matchCount = matches.length;
    found.push({ hit, rank, order: found.length });
  };

  for (const [hash, state] of boards) {
    if (!state) continue;
    const hrl: [DnaHash, EntryHash] = [dnaHash, hash];
    const boardMatches = matchesIn(state.name, q, 'Board');
    if (boardMatches.length) {
      add({ hrl }, { name: state.name, icon_src: icons.board }, 0, boardMatches);
    }
    for (const card of state.cards) {
      const titleMatches = matchesIn(card.props.title, q, 'Title');
      const matches = [
        ...titleMatches,
        ...matchesIn(card.props.description, q, 'Description'),
        ...Object.values(card.comments ?? {}).flatMap((c) => matchesIn(c.text, q, 'Comment')),
        ...Object.values(card.checklists ?? {}).flatMap((cl) => [
          ...matchesIn(cl.title, q, 'Checklist'),
          ...cl.items.flatMap((item) => matchesIn(item.text, q, 'Checklist')),
        ]),
      ];
      const inTitle = titleMatches.length > 0;
      if (matches.length === 0) continue;
      add(
        { hrl, context: card.id },
        { name: `${state.name}: ${card.props.title}`, icon_src: icons.card },
        inTitle ? 1 : 3,
        matches,
      );
    }
    for (const group of state.groups) {
      if (group.id === UNGROUPED_ID) continue;
      const columnMatches = matchesIn(group.name, q, 'Column');
      if (columnMatches.length) {
        add(
          { hrl, context: columnContext(group.id) },
          { name: `${state.name}: ${group.name}`, icon_src: icons.column },
          2,
          columnMatches,
        );
      }
    }
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, options.limit)
    .map((f) => f.hit);
}
