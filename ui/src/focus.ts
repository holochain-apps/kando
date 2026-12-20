import { encodeHashToBase64, type AgentPubKeyB64, type DnaHash, type EntryHash } from '@holochain/client';
import type { WAL } from '@theweave/api';
import type { ActiveBoard } from './boardSource';
import { columnStatuses, type ColumnStatus } from './columnStatus';

/** The boards of one KanDo cell (a network) of a group. */
export interface FocusCell {
  dnaHash: DnaHash;
  /** Shown before the board name when a group has several cells. */
  name: string;
  boards: ActiveBoard[];
}

/** One KanDo instance: in Moss, one group's tool. */
export interface FocusGroup {
  /** The applet hash in base64, or a fixed id outside Moss. */
  id: string;
  name: string;
  icon?: string;
  /** This person's key in the group. Cards assigned to it are theirs. */
  me: AgentPubKeyB64;
  cells: FocusCell[];
}

export interface FocusItem {
  /** Unique across groups and cells: dna, board and card. */
  key: string;
  groupId: string;
  groupName: string;
  /** Unique across groups and cells: dna and board. */
  boardKey: string;
  boardName: string;
  columnName: string;
  status: ColumnStatus;
  title: string;
  /** The color of the card's category, when it has one. */
  color?: string;
  wal: WAL;
  boardHash: EntryHash;
  dnaHash: DnaHash;
  cardId: string;
}

export interface FocusBoardRef {
  key: string;
  name: string;
  groupId: string;
}

/** What the person hides from the focus view: groups and boards, by id and board key. */
export interface Hidden {
  groups: string[];
  boards: string[];
}

const boardKeyOf = (dnaHash: DnaHash, boardHash: EntryHash) =>
  `${encodeHashToBase64(dnaHash)}/${encodeHashToBase64(boardHash)}`;

const boardLabel = (group: FocusGroup, cell: FocusCell, name: string) =>
  group.cells.length > 1 && cell.name ? `${cell.name} · ${name}` : name;

/**
 * Whether a card is this person's: assigned to them, or made by them and
 * assigned to no one, so that a person who works alone sees their own cards.
 */
export function isMine(card: { creator?: AgentPubKeyB64; props?: { agents?: AgentPubKeyB64[] } }, me: AgentPubKeyB64): boolean {
  const agents = card.props?.agents ?? [];
  return agents.length > 0 ? agents.includes(me) : card.creator === me;
}

/** Every board of every group, for the filter, in group then board order. */
export function focusBoards(groups: FocusGroup[]): FocusBoardRef[] {
  return groups.flatMap((g) =>
    g.cells.flatMap((c) =>
      c.boards
        .filter(([, state]) => !!state)
        .map(([hash, state]) => ({ key: boardKeyOf(c.dnaHash, hash), name: boardLabel(g, c, state.name), groupId: g.id })),
    ),
  );
}

/**
 * This person's cards (see isMine) that sit in a Next or Active column, in
 * group, board, column and card order. Archived cards and cards in Backlog or
 * Done columns are left out.
 */
export function focusItems(groups: FocusGroup[]): FocusItem[] {
  const items: FocusItem[] = [];
  for (const g of groups) {
    for (const c of g.cells) {
      for (const [hash, state] of c.boards) {
        if (!state) continue;
        const statuses = columnStatuses(state.groups ?? []);
        const boardKey = boardKeyOf(c.dnaHash, hash);
        const cards = new Map((state.cards ?? []).map((card) => [card.id, card]));
        for (const column of state.groups ?? []) {
          const status = statuses.get(column.id);
          if (status !== 'active' && status !== 'next') continue;
          for (const cardId of state.grouping?.[column.id] ?? []) {
            const card = cards.get(cardId);
            if (!card || !isMine(card, g.me)) continue;
            const color = state.categoryDefs?.find((d) => d.type === card.props.category)?.color;
            items.push({
              key: `${boardKey}/${card.id}`,
              groupId: g.id,
              groupName: g.name,
              boardKey,
              boardName: boardLabel(g, c, state.name),
              columnName: column.name,
              status,
              title: card.props.title,
              ...(color ? { color } : {}),
              wal: { hrl: [c.dnaHash, hash], context: card.id },
              boardHash: hash,
              dnaHash: c.dnaHash,
              cardId: card.id,
            });
          }
        }
      }
    }
  }
  return items;
}

/** Without the items of hidden groups and hidden boards. */
export function visibleItems(items: FocusItem[], hidden: Hidden): FocusItem[] {
  if (hidden.groups.length === 0 && hidden.boards.length === 0) return items;
  const groups = new Set(hidden.groups);
  const boards = new Set(hidden.boards);
  return items.filter((i) => !groups.has(i.groupId) && !boards.has(i.boardKey));
}

/** The items in the person's order. Items that the order does not name follow, in their own order. */
export function orderItems(items: FocusItem[], order: string[]): FocusItem[] {
  const rank = new Map(order.map((k, i) => [k, i]));
  return items
    .map((item, i) => ({ item, i, r: rank.get(item.key) }))
    .sort((a, b) => {
      if (a.r !== undefined && b.r !== undefined) return a.r - b.r;
      if (a.r !== undefined) return -1;
      if (b.r !== undefined) return 1;
      return a.i - b.i;
    })
    .map((x) => x.item);
}

/**
 * The new order after the person moves `key` to just before `before`, or to
 * the end when `before` is undefined. `shown` is the list as the person sees
 * it. The result names every item in `all` and nothing else, so it does not
 * grow with cards that left the view.
 */
export function moveItem(all: FocusItem[], order: string[], shown: FocusItem[], key: string, before: string | undefined): string[] {
  const list = shown.map((i) => i.key).filter((k) => k !== key);
  const at = before === undefined ? list.length : list.indexOf(before);
  list.splice(at < 0 ? list.length : at, 0, key);
  const placed = new Set(list);
  const rest = orderItems(all, order).map((i) => i.key).filter((k) => !placed.has(k));
  return [...list, ...rest];
}

/**
 * The groups to report to Moss as shown: undefined when none is hidden, which
 * Moss takes as all. A group is hidden when it is unticked, or when it has
 * boards and every one of them is unticked.
 */
export function shownGroupIds(groupIds: string[], hidden: Hidden, boards: FocusBoardRef[] = []): string[] | undefined {
  const isHidden = (id: string) => {
    if (hidden.groups.includes(id)) return true;
    const own = boards.filter((b) => b.groupId === id);
    return own.length > 0 && own.every((b) => hidden.boards.includes(b.key));
  };
  if (!groupIds.some(isHidden)) return undefined;
  return groupIds.filter((id) => !isHidden(id));
}
