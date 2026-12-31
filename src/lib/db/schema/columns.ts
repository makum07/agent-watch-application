import { bigint, customType, text } from 'drizzle-orm/pg-core';
import { user } from './auth';

// Column helpers shared by every schema file.

/** Epoch milliseconds, as `Date.now()` returns; read back as a JS number. */
export const epochMs = () => bigint({ mode: 'number' });

/** Postgres full-text search vector; only ever written by a generated column. */
export const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

/**
 * The data source a row came from (see "Data Source" in GLOSSARY.md). One
 * database holds every source, so the tables a source owns directly carry
 * this column.
 */
export const DEFAULT_SOURCE_ID = 'default';

/**
 * The user a row belongs to (ADR-0009). Every write sets it and every read
 * filters by it. It is nullable only because rows written before sign-in
 * existed have no owner until the first sign-in on a machine claims them;
 * nothing writes a NULL owner any more.
 */
export const ownerId = () => text().references(() => user.id);
