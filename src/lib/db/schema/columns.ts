import { bigint, customType } from 'drizzle-orm/pg-core';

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
