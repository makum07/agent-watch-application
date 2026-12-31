import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { env } from '@/config/env';

// The one connection to Postgres (ADR-0007). Local development points
// DATABASE_URL at the Docker database (`npm run db:up`); the cloud
// deployment points it at the managed database. Nothing else changes.

/** Any Drizzle Postgres database: node-postgres in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT>;

// Kept on `globalThis` rather than in a module variable: server.ts and the
// Next.js route handlers load separate copies of this module (see
// job-control.ts), and they should share one connection pool.
const KEY = '__agentwatchDb';

export function getDb(): Db {
  const g = globalThis as Record<string, unknown>;
  if (typeof g[KEY] === 'function') g[KEY] = (g[KEY] as () => Db)();
  if (g[KEY]) return g[KEY] as Db;
  if (!env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Run `npm run db:up` and copy DATABASE_URL from .env.local.example into .env.local (see docs/database.md).',
    );
  }
  // snake_case maps the schema's camelCase properties to the database's
  // column names; drizzle.config.ts uses the same setting.
  const db = drizzle({
    client: new Pool({ connectionString: env.DATABASE_URL }),
    casing: 'snake_case',
  });
  g[KEY] = db;
  return db;
}

/**
 * Points the app at another database. Tests pass a function, so the
 * in-memory database is only created in test files that use it.
 */
export function setDb(db: Db | (() => Db)): void {
  (globalThis as Record<string, unknown>)[KEY] = db;
}
