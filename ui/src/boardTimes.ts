import type { BoardDelta, BoardState, Card, Group } from './board';

/** 100-nanosecond steps between 1582-10-15, where v1 uuids start, and the Unix epoch. */
const UUID_EPOCH_OFFSET = 0x01b21dd213814000n;

const UUID_V1 = /^([0-9a-f]{8})-([0-9a-f]{4})-1([0-9a-f]{3})-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** When a v1 uuid was made, in milliseconds since the Unix epoch. Undefined for any other id. */
export function uuidTime(id: string): number | undefined {
  const parts = UUID_V1.exec(id);
  if (!parts) return undefined;
  const [, low, mid, high] = parts;
  return Number((BigInt(`0x${high}${mid}${low}`) - UUID_EPOCH_OFFSET) / 10000n);
}

/** The latest of `times`, leaving out the ones that are not usable times. */
export function latest(...times: Array<number | undefined>): number | undefined {
  let newest: number | undefined;
  for (const time of times) {
    if (Number.isFinite(time) && time! > 0 && (newest === undefined || time! > newest)) newest = time;
  }
  return newest;
}

/** The ids of the cards and columns that `delta` changed. */
function changedIds(delta: BoardDelta): string[] {
  switch (delta.type) {
    case 'add-card':
      return [delta.value.id];
    case 'convert-checklist-item':
      return [delta.id, delta.card.id];
    case 'add-group':
      return [delta.group.id];
    case 'update-card-group':
      return [delta.id, delta.group];
    default:
      return 'id' in delta ? [delta.id] : [];
  }
}

export type BoardTimes = {
  board: number | undefined;
  card(card: Card): number | undefined;
  column(group: Group): number | undefined;
};

/**
 * When a board and its cards and columns last changed, in milliseconds since
 * the Unix epoch. The state stores no such time, so it comes from the feed,
 * which holds only the last MAX_FEED_ITEMS changes, and for older changes from
 * the times of comments and checklists and from the v1 uuids of new items.
 * `createdAt` is when the board document was made: a new, copied or imported
 * board has no feed items of its own yet.
 */
export function boardTimes(state: BoardState, createdAt?: number): BoardTimes {
  const changed = new Map<string, number | undefined>();
  let newest = createdAt;
  for (const [key, content] of Object.entries(state.feed ?? {})) {
    // The key is `<author>.<milliseconds>`, see newFeedKey in board.ts.
    const time = parseInt(key.split('.')[1]);
    newest = latest(newest, time);
    if (!content?.delta) continue;
    for (const id of changedIds(content.delta)) changed.set(id, latest(changed.get(id), time));
  }

  const card = (c: Card) =>
    latest(
      uuidTime(c.id),
      changed.get(c.id),
      ...Object.values(c.comments ?? {}).map((x) => x.timestamp),
      ...Object.values(c.checklists ?? {}).map((x) => x.timestamp),
    );
  const cardTimes = new Map(state.cards.map((c) => [c.id, card(c)]));

  return {
    board: latest(newest, ...cardTimes.values()),
    card: (c) => cardTimes.get(c.id),
    column: (g) =>
      latest(
        uuidTime(g.id),
        changed.get(g.id),
        ...(state.grouping?.[g.id] ?? []).map((id) => cardTimes.get(id)),
      ),
  };
}
