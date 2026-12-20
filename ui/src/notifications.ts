import type { AgentPubKeyB64, DnaHash, EntryHash } from '@holochain/client';
import type { WAL } from '@theweave/api';
import type { BoardState, FeedItem } from './board';
import { columnStatuses, type ColumnStatus } from './columnStatus';
import { isMine } from './focus';

/**
 * What Moss does with a notification, named by its effect: nothing; a line
 * in the activity feed; also a dot on the tray icon; also an OS alert.
 */
export type Level = 'off' | 'feed' | 'dot' | 'alert';
export const LEVELS: Level[] = ['off', 'feed', 'dot', 'alert'];
export const LEVEL_LABELS: Record<Level, string> = { off: 'Off', feed: 'Feed', dot: 'Dot', alert: 'Alert' };
export const LEVEL_HELP: Record<Level, string> = {
  off: 'No notification',
  feed: 'Only in the Moss activity feed',
  dot: 'In the activity feed, with a dot on the Moss icon',
  alert: 'In the activity feed, with a dot and a system notification',
};
const RANK: Record<Level, number> = { off: 0, feed: 1, dot: 2, alert: 3 };
const URGENCY: Record<Exclude<Level, 'off'>, 'low' | 'medium' | 'high'> = { feed: 'low', dot: 'medium', alert: 'high' };

/** Whose card an event is about. Board events have one setting for all. */
export type Scope = 'my' | 'other' | 'all';

export type EventId =
  | 'assigned'
  | 'unassigned'
  | 'commentActive'
  | 'commentIdle'
  | 'toActive'
  | 'toNext'
  | 'toDone'
  | 'toBacklog'
  | 'edit'
  | 'newCard'
  | 'newBoard'
  | 'boardSettings';

export interface EventDef {
  id: EventId;
  label: string;
  scopes: Scope[];
}

/** The rows of the settings, in order. */
export const EVENTS: EventDef[] = [
  { id: 'assigned', label: 'Assigned to me', scopes: ['my'] },
  { id: 'unassigned', label: 'Unassigned from me', scopes: ['my'] },
  { id: 'commentActive', label: 'Comment, card in Active or Next', scopes: ['my', 'other'] },
  { id: 'commentIdle', label: 'Comment, card in Backlog or Done', scopes: ['my', 'other'] },
  { id: 'toActive', label: 'Moved into Active', scopes: ['my', 'other'] },
  { id: 'toNext', label: 'Moved into Next', scopes: ['my', 'other'] },
  { id: 'toDone', label: 'Moved into Done', scopes: ['my', 'other'] },
  { id: 'toBacklog', label: 'Moved back to Backlog', scopes: ['my', 'other'] },
  { id: 'edit', label: 'Edits and checklists', scopes: ['my', 'other'] },
  { id: 'newCard', label: 'New card', scopes: ['other'] },
  { id: 'newBoard', label: 'New board', scopes: ['all'] },
  { id: 'boardSettings', label: 'Board settings', scopes: ['all'] },
];

/** A setting's key: event and scope. */
export const settingKey = (event: EventId, scope: Scope) => `${event}.${scope}`;
export type NotificationLevels = Record<string, Level>;

const ALL_KEYS = EVENTS.flatMap((e) => e.scopes.map((s) => settingKey(e.id, s)));

function levels(my: Partial<Record<EventId, Level>>, other: Partial<Record<EventId, Level>>, all: Partial<Record<EventId, Level>>): NotificationLevels {
  const out: NotificationLevels = {};
  for (const e of EVENTS) {
    for (const s of e.scopes) {
      const from = s === 'my' ? my : s === 'other' ? other : all;
      out[settingKey(e.id, s)] = from[e.id] ?? 'off';
    }
  }
  return out;
}

export type PresetId = 'needsMe' | 'myCards' | 'everything' | 'off';

/** The presets, quietest default first after none. */
export const PRESETS: Array<{ id: PresetId; label: string; help: string; levels: NotificationLevels }> = [
  {
    id: 'needsMe',
    label: 'Only what needs me',
    help: 'Alerts when you are assigned, your card starts, or someone comments on it.',
    levels: levels(
      { assigned: 'alert', unassigned: 'feed', commentActive: 'alert', commentIdle: 'feed', toActive: 'alert', toNext: 'dot', toDone: 'feed', toBacklog: 'dot', edit: 'feed' },
      {},
      { newBoard: 'feed' },
    ),
  },
  {
    id: 'myCards',
    label: 'My cards',
    help: 'Everything that happens to your cards. Other cards stay quiet.',
    levels: levels(
      { assigned: 'alert', unassigned: 'dot', commentActive: 'alert', commentIdle: 'dot', toActive: 'alert', toNext: 'dot', toDone: 'dot', toBacklog: 'dot', edit: 'feed' },
      {},
      { newBoard: 'feed', boardSettings: 'feed' },
    ),
  },
  {
    id: 'everything',
    label: 'Everything',
    help: 'Your cards as in "My cards", and other cards in the activity feed.',
    levels: levels(
      { assigned: 'alert', unassigned: 'dot', commentActive: 'alert', commentIdle: 'dot', toActive: 'alert', toNext: 'dot', toDone: 'dot', toBacklog: 'dot', edit: 'feed' },
      { commentActive: 'feed', commentIdle: 'feed', toActive: 'feed', toNext: 'feed', toDone: 'feed', toBacklog: 'feed', edit: 'feed', newCard: 'feed' },
      { newBoard: 'feed', boardSettings: 'feed' },
    ),
  },
  { id: 'off', label: 'Off', help: 'No notifications from KanDo.', levels: levels({}, {}, {}) },
];

export const DEFAULT_LEVELS: NotificationLevels = PRESETS[0].levels;

/** The preset that the levels equal, or undefined when the person set their own. */
export function presetOf(lv: NotificationLevels): PresetId | undefined {
  return PRESETS.find((p) => ALL_KEYS.every((k) => (lv[k] ?? 'off') === p.levels[k]))?.id;
}

const isLevel = (v: unknown): v is Level => typeof v === 'string' && (LEVELS as string[]).includes(v);

/** Levels as saved, with the defaults for any that are missing or bad. */
export function readLevels(saved: unknown): NotificationLevels {
  const out = { ...DEFAULT_LEVELS };
  if (saved && typeof saved === 'object') {
    for (const k of ALL_KEYS) {
      const v = (saved as Record<string, unknown>)[k];
      if (isLevel(v)) out[k] = v;
    }
  }
  return out;
}

/**
 * The levels for settings saved by KanDo before 0.20: none, low, medium or
 * high per kind of change. Each old setting sets the new rows it covered.
 */
export function migrateOldSettings(old: Record<string, unknown>): NotificationLevels {
  const map = (v: unknown): Level | undefined =>
    v === '' ? 'off' : v === 'low' ? 'feed' : v === 'medium' ? 'dot' : v === 'high' ? 'alert' : undefined;
  const out = { ...DEFAULT_LEVELS };
  const set = (oldKey: string, keys: string[]) => {
    const v = map(old[oldKey] ?? (oldKey === 'assignedMe' ? old['assignedToMe'] : undefined));
    if (v) for (const k of keys) out[k] = v;
  };
  const both = (e: EventId[], scope: Scope) => e.map((id) => settingKey(id, scope));
  set('assignedMe', [settingKey('assigned', 'my')]);
  set('moveMy', both(['toActive', 'toNext', 'toDone', 'toBacklog'], 'my'));
  set('moveAny', both(['toActive', 'toNext', 'toDone', 'toBacklog'], 'other'));
  set('commentMy', both(['commentActive', 'commentIdle'], 'my'));
  set('commentAny', both(['commentActive', 'commentIdle'], 'other'));
  set('updateMy', [settingKey('edit', 'my')]);
  set('updateAny', [settingKey('edit', 'other')]);
  set('addCard', [settingKey('newCard', 'other')]);
  set('addBoard', [settingKey('newBoard', 'all')]);
  set('updateBoard', [settingKey('boardSettings', 'all')]);
  return out;
}

/** How a board notifies, set from the board's menu: as the settings say, only about my cards, or not at all. */
export type BoardMode = 'normal' | 'mine' | 'muted';

const cardOf = (state: BoardState, id: string) => (state.cards ?? []).find((c) => c.id === id);

/** The column a card is in. */
function columnOf(state: BoardState, cardId: string): string | undefined {
  return Object.keys(state.grouping ?? {}).find((g) => (state.grouping[g] ?? []).includes(cardId));
}

/** The card a change is about, if any. */
export function cardIdOf(item: FeedItem): string | undefined {
  const delta = item.content.delta as { type: string; id?: string; value?: { id: string } };
  if (delta.type === 'add-card') return delta.value?.id;
  if (delta.type === 'delete-card') return undefined;
  return typeof delta.id === 'string' && delta.type !== 'set-group-order' ? delta.id : undefined;
}

const MOVE_EVENT: Record<ColumnStatus, EventId> = { active: 'toActive', next: 'toNext', done: 'toDone', backlog: 'toBacklog' };

/**
 * What a change means for `me`: the event and whose card it is about.
 * Undefined for their own changes and for changes no setting covers, such as
 * a move between two columns of the same status.
 */
export function classify(me: AgentPubKeyB64, state: BoardState, item: FeedItem): { event: EventId; scope: Scope } | undefined {
  if (item.author === me) return undefined;
  const delta = item.content.delta;
  const context = (item.content.context ?? {}) as { from?: string; before?: string[] };
  const scopeOf = (id: string): Scope | undefined => {
    const card = cardOf(state, id);
    return card ? (isMine(card, me) ? 'my' : 'other') : undefined;
  };
  switch (delta.type) {
    case 'create':
      return { event: 'newBoard', scope: 'all' };
    case 'set-status':
    case 'set-state':
    case 'set-name':
    case 'set-props':
    case 'add-group':
    case 'set-groups':
    case 'set-group-order':
    case 'set-label-defs':
    case 'set-category-defs':
      return { event: 'boardSettings', scope: 'all' };
    case 'add-card': {
      const agents = delta.value?.props?.agents ?? [];
      if (agents.includes(me)) return { event: 'assigned', scope: 'my' };
      return cardOf(state, delta.value?.id) ? { event: 'newCard', scope: 'other' } : undefined;
    }
    case 'update-card-group': {
      const scope = scopeOf(delta.id);
      if (!scope) return undefined;
      const statuses = columnStatuses(state.groups ?? []);
      const to = statuses.get(delta.group);
      // The archive column has no status.
      if (!to) return undefined;
      if (context.from !== undefined && statuses.get(context.from) === to) return undefined;
      return { event: MOVE_EVENT[to], scope };
    }
    case 'update-card-props':
    case 'add-card-checklist':
    case 'update-card-checklist':
    case 'add-checklist-item':
    case 'delete-checklist-item':
    case 'set-checklist-item-state':
    case 'convert-checklist-item':
    case 'delete-card-checklist': {
      const scope = scopeOf(delta.id);
      return scope ? { event: 'edit', scope } : undefined;
    }
    case 'set-card-agents': {
      if (!cardOf(state, delta.id)) return undefined;
      const now = delta.agents.includes(me);
      // Feed items written before 0.20 do not say who was assigned before.
      const before = Array.isArray(context.before) ? context.before.includes(me) : undefined;
      if (now && before !== true) return { event: 'assigned', scope: 'my' };
      if (!now && before === true) return { event: 'unassigned', scope: 'my' };
      return undefined;
    }
    case 'add-card-comment':
    case 'update-card-comment': {
      const scope = scopeOf(delta.id);
      if (!scope) return undefined;
      const column = columnOf(state, delta.id);
      const status = column ? columnStatuses(state.groups ?? []).get(column) : undefined;
      return { event: status === 'active' || status === 'next' ? 'commentActive' : 'commentIdle', scope };
    }
  }
  return undefined;
}

/** The level for a change, by the person's settings and the board's mode. */
export function levelOf(me: AgentPubKeyB64, state: BoardState, item: FeedItem, lv: NotificationLevels, mode: BoardMode = 'normal'): Level {
  if (mode === 'muted') return 'off';
  const c = classify(me, state, item);
  if (!c) return 'off';
  if (mode === 'mine' && c.scope !== 'my') return 'off';
  return lv[settingKey(c.event, c.scope)] ?? 'off';
}

/** A notification as Moss takes it in `notifyFrame`. */
export interface KanDoNotification {
  title: string;
  body: string;
  notification_type: string;
  icon_src: undefined;
  urgency: 'low' | 'medium' | 'high';
  fromAgent: AgentPubKeyB64;
  aboutWal: WAL;
  timestamp: number;
}

export interface BuildInput {
  me: AgentPubKeyB64;
  dnaHash: DnaHash;
  boardHash: EntryHash;
  state: BoardState;
  items: FeedItem[];
  levels: NotificationLevels;
  boardMode?: BoardMode;
  /** Whether a feed item, by its key, was already handled. */
  seen: (key: string) => boolean;
  /** Records a feed item as handled, before any name is looked up, so a second call does not take it too. */
  markSeen: (key: string, timestamp: number) => void;
  /** The text of a change, without its author: board.ts deltaToFeedString. */
  describe: (state: BoardState, item: FeedItem) => string;
  /** A person's name for the text. */
  nameOf: (agent: AgentPubKeyB64) => Promise<string>;
}

/** The key under which a feed item counts as handled. */
export const feedItemKey = (item: FeedItem) => `${item.author}.${item.timestamp.getTime()}`;

/**
 * The notifications for the new items of a board's feed. Every new item,
 * notified or not, is marked seen first, so that none is looked at twice.
 * The changes of one author to one card, or to the board, make one
 * notification at the highest of their levels, which links to the card or
 * the board.
 */
export async function buildNotifications(input: BuildInput): Promise<KanDoNotification[]> {
  const { me, dnaHash, boardHash, state, items, levels: lv, boardMode, seen, markSeen, describe, nameOf } = input;
  const groups = new Map<string, Array<{ item: FeedItem; level: Exclude<Level, 'off'> }>>();
  for (const item of items) {
    const key = feedItemKey(item);
    if (seen(key)) continue;
    markSeen(key, item.timestamp.getTime());
    const level = levelOf(me, state, item, lv, boardMode);
    if (level === 'off') continue;
    const group = `${item.author}/${cardIdOf(item) ?? ''}`;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push({ item, level });
  }
  const notifications: KanDoNotification[] = [];
  for (const changes of groups.values()) {
    // The change at the highest level speaks for the group; among equals, the latest.
    const top = changes.reduce((a, b) =>
      RANK[b.level] > RANK[a.level] || (RANK[b.level] === RANK[a.level] && b.item.timestamp >= a.item.timestamp) ? b : a,
    );
    const { item, level } = top;
    const cardId = cardIdOf(item);
    const card = cardId ? cardOf(state, cardId) : undefined;
    let body = `${await nameOf(item.author)} ${describe(state, item)}`;
    const delta = item.content.delta;
    if (delta.type === 'set-card-agents') {
      const names = await Promise.all(delta.agents.map((a) => (a === me ? Promise.resolve('you') : nameOf(a))));
      body = names.length ? `${body} to ${names.join(', ')}` : `${body}: no one`;
    }
    const more = changes.length - 1;
    if (more > 0) body = `${body} (and ${more} more change${more > 1 ? 's' : ''})`;
    notifications.push({
      title: card ? `${state.name}: ${card.props.title}` : state.name,
      body,
      notification_type: delta.type,
      icon_src: undefined,
      urgency: URGENCY[level],
      fromAgent: item.author,
      aboutWal: { hrl: [dnaHash, boardHash], context: card ? card.id : '' },
      timestamp: Math.max(...changes.map((c) => c.item.timestamp.getTime())),
    });
  }
  return notifications;
}
