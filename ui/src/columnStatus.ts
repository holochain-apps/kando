/**
 * What a column means for a person's focus. A board can set it on each
 * column; a column without one gets a default from its place on the board.
 *
 *   backlog  not committed to
 *   next     committed to, not started
 *   active   being worked on
 *   done     finished
 */
export type ColumnStatus = 'backlog' | 'next' | 'active' | 'done';

export const COLUMN_STATUSES: ColumnStatus[] = ['backlog', 'next', 'active', 'done'];

export const STATUS_LABELS: Record<ColumnStatus, string> = {
  backlog: 'Backlog',
  next: 'Next',
  active: 'Active',
  done: 'Done',
};

/** board.ts `UngroupedId`, the archive column. Not imported: board.ts loads syn. */
const UNGROUPED_ID = '_';

export type StatusColumn = { id: string; status?: ColumnStatus };

export const isColumnStatus = (v: unknown): v is ColumnStatus =>
  typeof v === 'string' && (COLUMN_STATUSES as string[]).includes(v);

/**
 * The default status of the column at `index` of `count` columns, the archive
 * column not counted. One column is active. Two are active and done. With
 * three or more, the first is backlog, the last is done, and the others are active.
 */
export function defaultStatus(index: number, count: number): ColumnStatus {
  if (count <= 1) return 'active';
  if (index === count - 1) return 'done';
  if (count >= 3 && index === 0) return 'backlog';
  return 'active';
}

/** The status of every column but the archive column, by column id. */
export function columnStatuses(columns: StatusColumn[]): Map<string, ColumnStatus> {
  const real = columns.filter((c) => c.id !== UNGROUPED_ID);
  return new Map(real.map((c, i) => [c.id, isColumnStatus(c.status) ? c.status : defaultStatus(i, real.length)]));
}
