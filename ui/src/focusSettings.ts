import { writable, type Readable } from 'svelte/store';
import type { Hidden } from './focus';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const K_HIDDEN = 'kando.focus.hidden';
const K_ORDER = 'kando.focus.order';
const K_LIMIT = 'kando.focus.limit';
export const MIN_LIMIT = 1;
export const MAX_LIMIT = 99;

/** How many active items the person wants to work on at one time, unless they set another number. */
export const DEFAULT_LIMIT = 3;

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/**
 * The person's choices for the focus view, kept on this device: the groups and
 * boards they hide, their order of items, and their limit of active items.
 */
export class FocusSettings {
  private _hidden = writable<Hidden>({ groups: [], boards: [] });
  private _order = writable<string[]>([]);
  private _limit = writable<number>(DEFAULT_LIMIT);
  hidden: Readable<Hidden> = { subscribe: this._hidden.subscribe };
  order: Readable<string[]> = { subscribe: this._order.subscribe };
  limit: Readable<number> = { subscribe: this._limit.subscribe };

  constructor(private storage: Store) {
    this.readAll();
  }

  private readJson(key: string): unknown {
    try {
      const raw = this.storage.getItem(key);
      return raw == null ? undefined : JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  private write(key: string, value: unknown) {
    try {
      this.storage.setItem(key, JSON.stringify(value));
    } catch {
      // storage full or blocked: keep working in memory
    }
  }

  private readHidden(): Hidden {
    const v = this.readJson(K_HIDDEN) as Partial<Hidden> | undefined;
    if (v && typeof v === 'object' && isStrings(v.groups) && isStrings(v.boards)) {
      return { groups: [...v.groups], boards: [...v.boards] };
    }
    return { groups: [], boards: [] };
  }

  private readOrder(): string[] {
    const v = this.readJson(K_ORDER);
    return isStrings(v) ? v : [];
  }

  private readLimit(): number {
    const v = this.readJson(K_LIMIT);
    return typeof v === 'number' && Number.isInteger(v) && v >= MIN_LIMIT ? Math.min(v, MAX_LIMIT) : DEFAULT_LIMIT;
  }

  private readAll() {
    this._hidden.set(this.readHidden());
    this._order.set(this.readOrder());
    this._limit.set(this.readLimit());
  }

  private toggle(field: keyof Hidden, id: string) {
    this._hidden.update((h) => {
      const list = h[field].includes(id) ? h[field].filter((x) => x !== id) : [...h[field], id];
      const next = { ...h, [field]: list };
      this.write(K_HIDDEN, next);
      return next;
    });
  }

  toggleGroup(id: string) {
    this.toggle('groups', id);
  }

  toggleBoard(key: string) {
    this.toggle('boards', key);
  }

  setOrder(order: string[]) {
    this.write(K_ORDER, order);
    this._order.set(order);
  }

  /** At least one active item, at most 99. */
  setLimit(limit: number) {
    const n = Number.isInteger(limit) ? Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, limit)) : DEFAULT_LIMIT;
    this.write(K_LIMIT, n);
    this._limit.set(n);
  }

  /**
   * Follows the changes that this person's other windows make. The browser
   * sends a `storage` event to every other window of the same origin. Returns
   * the stop function.
   */
  watchOtherWindows(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>): () => void {
    const onStorage = (e: Event) => {
      const key = (e as StorageEvent).key;
      if (key === null) return this.readAll();
      if (key === K_HIDDEN) this._hidden.set(this.readHidden());
      if (key === K_ORDER) this._order.set(this.readOrder());
      if (key === K_LIMIT) this._limit.set(this.readLimit());
    };
    target.addEventListener('storage', onStorage);
    return () => target.removeEventListener('storage', onStorage);
  }
}
