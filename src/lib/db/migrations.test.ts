import { PGlite } from '@electric-sql/pglite';
import { getTableName, is, sql } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { PgTable } from 'drizzle-orm/pg-core';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  MIGRATIONS_FOLDER,
  assertDatabaseUpToDate,
  compareMigrations,
  readAppliedMigrations,
  readMigrationFiles,
} from './migration-status';
import * as analysis from './schema/analysis';
import * as auth from './schema/auth';
import * as feedback from './schema/feedback';
import * as sessions from './schema/sessions';
import * as settings from './schema/settings';
import * as skills from './schema/skills';

// Applies db/migrations to an in-memory Postgres (PGlite), the same way
// `npm run db:migrate` applies them to the Docker or cloud database.

// One database for the whole file: starting PGlite is the slow part.
let db: PgliteDatabase;
beforeAll(async () => {
  db = drizzle({ client: new PGlite(), casing: 'snake_case' });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
});

const schemaTables = [analysis, auth, feedback, sessions, settings, skills]
  .flatMap((module) => Object.values(module))
  .filter((value) => is(value, PgTable))
  .map((table) => getTableName(table))
  .sort();

describe('database migrations', () => {
  it('create every table the schema defines on an empty database', async () => {
    const result = await db.execute<{ table_name: string }>(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
    );
    expect(result.rows.map((r) => r.table_name)).toEqual(schemaTables);
  });

  it('apply nothing the second time', async () => {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    const result = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`,
    );
    expect(result.rows[0].n).toBe(readMigrationFiles().length);
  });

  it('record hashes that db:status recognises as applied', async () => {
    const result = await db.execute<{ hash: string; created_at: string }>(
      sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations`,
    );
    const applied = result.rows.map((r) => ({
      hash: r.hash,
      createdAt: Number(r.created_at),
    }));
    const states = compareMigrations(readMigrationFiles(), applied);
    expect(states.every((s) => s.status === 'applied')).toBe(true);
  });

  it('find sessions by a word prefix in the title, project or tags', async () => {
    await db.insert(sessions.sessionHistory).values({
      sessionId: 's1',
      title: 'Refactor the billing service',
      project: 'zeroni',
      tags: ['payments'],
      firstOpened: 1,
      lastOpened: 1,
    });
    const find = async (prefix: string) =>
      (
        await db
          .select({ id: sessions.sessionHistory.sessionId })
          .from(sessions.sessionHistory)
          .where(
            sql`${sessions.sessionHistory.searchVector} @@ to_tsquery('simple', ${`${prefix}:*`})`,
          )
      ).map((r) => r.id);

    expect(await find('bill')).toEqual(['s1']);
    expect(await find('zeron')).toEqual(['s1']);
    expect(await find('payment')).toEqual(['s1']);
    expect(await find('invoice')).toEqual([]);
  });
});

describe('assertDatabaseUpToDate', () => {
  it('passes when every migration is applied', async () => {
    expect(await readAppliedMigrations(db)).toHaveLength(
      readMigrationFiles().length,
    );
    await expect(assertDatabaseUpToDate(db)).resolves.toBeUndefined();
  });

  it('stops the server with the command to run when migrations are missing', async () => {
    const db = drizzle({ client: new PGlite(), casing: 'snake_case' });
    expect(await readAppliedMigrations(db)).toEqual([]);
    await expect(assertDatabaseUpToDate(db)).rejects.toThrow(
      /0000_baseline is pending.*npm run db:migrate/,
    );
  });
});

describe('compareMigrations', () => {
  const file = (tag: string, when: number, hash = `h${when}`) => ({
    tag,
    when,
    hash,
  });

  it('marks a migration edited after it was applied as changed', () => {
    const states = compareMigrations(
      [file('0000_a', 1)],
      [{ hash: 'old', createdAt: 1 }],
    );
    expect(states).toEqual([{ tag: '0000_a', when: 1, status: 'changed' }]);
  });

  it('marks a migration older than the newest applied one as out of order', () => {
    const states = compareMigrations(
      [file('0000_a', 1), file('0001_b', 2), file('0002_c', 3)],
      [
        { hash: 'h1', createdAt: 1 },
        { hash: 'h3', createdAt: 3 },
      ],
    );
    expect(states.map((s) => s.status)).toEqual([
      'applied',
      'out-of-order',
      'applied',
    ]);
  });

  it('lists a migration applied from another branch as unknown', () => {
    const states = compareMigrations(
      [file('0000_a', 1), file('0001_b', 5)],
      [
        { hash: 'h1', createdAt: 1 },
        { hash: 'x', createdAt: 2 },
      ],
    );
    expect(states.map((s) => [s.tag, s.status])).toEqual([
      ['0000_a', 'applied'],
      ['0001_b', 'pending'],
      [null, 'unknown'],
    ]);
  });
});
