// Helpers for writing transcript data to Postgres.

/**
 * Removes NUL characters, which Postgres `text` and `jsonb` both reject but
 * Claude Code transcripts can contain. Walks arrays and plain objects, so
 * it also cleans values bound for `jsonb` columns.
 */
export function stripNul<T>(value: T): T {
  if (typeof value === 'string') {
    return (value.includes('\0') ? value.replaceAll('\0', '') : value) as T;
  }
  if (Array.isArray(value)) return value.map(stripNul) as T;
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, stripNul(v)]),
    ) as T;
  }
  return value;
}

/**
 * Splits rows for a bulk insert. Postgres allows at most 65,535 bound values
 * in one statement, so a wide table needs batches of a few hundred rows.
 */
export function inBatches<T>(rows: T[], size = 500): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < rows.length; i += size) {
    batches.push(rows.slice(i, i + size));
  }
  return batches;
}

/** Epoch milliseconds for an ISO time, or null when it is missing or invalid. */
export function toEpochMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}
