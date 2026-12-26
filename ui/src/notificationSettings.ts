import { migrateOldSettings, readLevels, type BoardMode, type NotificationLevels } from './notifications';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const K_LEVELS = 'kando.notify.levels';
/** Where KanDo before 0.20 kept its settings: none, low, medium or high per kind of change. */
const K_OLD = 'notifications';
const K_BOARD = 'kando.notify.board.';

function readJson(storage: Store, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw == null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function write(storage: Store, key: string, value: string) {
  try {
    storage.setItem(key, value);
  } catch {
    // storage full or blocked: keep working in memory
  }
}

/**
 * The person's notification levels on this device. Settings from before 0.20
 * are carried over once; without any, the "Only what needs me" preset.
 */
export function loadLevels(storage: Store): NotificationLevels {
  const saved = readJson(storage, K_LEVELS);
  if (saved !== undefined) return readLevels(saved);
  const old = readJson(storage, K_OLD);
  const levels = old && typeof old === 'object' ? migrateOldSettings(old as Record<string, unknown>) : readLevels(undefined);
  saveLevels(storage, levels);
  return levels;
}

export function saveLevels(storage: Store, levels: NotificationLevels) {
  write(storage, K_LEVELS, JSON.stringify(levels));
}

const isMode = (v: unknown): v is BoardMode => v === 'normal' || v === 'mine' || v === 'muted';

/** How one board notifies on this device, by its hash in base64. */
export function loadBoardMode(storage: Store, boardB64: string): BoardMode {
  const v = readJson(storage, K_BOARD + boardB64);
  return isMode(v) ? v : 'normal';
}

export function saveBoardMode(storage: Store, boardB64: string, mode: BoardMode) {
  write(storage, K_BOARD + boardB64, JSON.stringify(mode));
}
