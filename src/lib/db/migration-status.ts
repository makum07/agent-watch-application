import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import type { Db } from './client';

// Compares the migrations in db/migrations with the ones a database has
// applied, for `npm run db:status` and the server's start-up check. Drizzle records an applied migration only
// as the hash of its SQL file and the `when` time from meta/_journal.json, so
// this maps those back to file names.

export const MIGRATIONS_FOLDER = path.join(process.cwd(), 'db', 'migrations');

/** One migration file, as listed in meta/_journal.json. */
export interface MigrationFile {
  tag: string;
  when: number;
  hash: string;
}

/**
 * A row of Drizzle's drizzle.__drizzle_migrations table. Drizzle stores the
 * migration's `when` here, not the time it was applied.
 */
export interface AppliedMigration {
  hash: string;
  createdAt: number;
}

export interface MigrationState {
  /** The file name without .sql; null when this branch has no such file. */
  tag: string | null;
  /** When the migration was generated. */
  when: number;
  /**
   * - applied: in the database, with the same SQL as the file.
   * - pending: not applied yet; `npm run db:migrate` applies it.
   * - changed: applied, but the file was edited afterwards, so the database
   *   has the old SQL. Put the edit in a new migration instead.
   * - out-of-order: not applied, and older than the newest applied one.
   *   Drizzle only applies migrations newer than the newest applied, so it
   *   would skip this one silently. Regenerate it so it comes last.
   * - unknown: applied from a branch whose migration this branch lacks.
   */
  status: 'applied' | 'pending' | 'changed' | 'out-of-order' | 'unknown';
}

interface Journal {
  entries: { tag: string; when: number }[];
}

export function readMigrationFiles(
  folder = MIGRATIONS_FOLDER,
): MigrationFile[] {
  const journal = JSON.parse(
    fs.readFileSync(path.join(folder, 'meta', '_journal.json'), 'utf8'),
  ) as Journal;
  return journal.entries.map((entry) => ({
    tag: entry.tag,
    when: entry.when,
    // The same hash Drizzle's migrator stores: sha256 of the whole file.
    hash: crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(folder, `${entry.tag}.sql`), 'utf8'))
      .digest('hex'),
  }));
}

export function compareMigrations(
  files: MigrationFile[],
  applied: AppliedMigration[],
): MigrationState[] {
  const appliedByTime = new Map(applied.map((a) => [a.createdAt, a]));
  const newestApplied = Math.max(0, ...applied.map((a) => a.createdAt));
  const states: MigrationState[] = files.map((file) => {
    const row = appliedByTime.get(file.when);
    if (!row) {
      return {
        tag: file.tag,
        when: file.when,
        status: file.when < newestApplied ? 'out-of-order' : 'pending',
      };
    }
    return {
      tag: file.tag,
      when: file.when,
      status: row.hash === file.hash ? 'applied' : 'changed',
    };
  });
  const known = new Set(files.map((f) => f.when));
  for (const row of applied) {
    if (!known.has(row.createdAt)) {
      states.push({ tag: null, when: row.createdAt, status: 'unknown' });
    }
  }
  return states;
}

export async function readAppliedMigrations(
  db: Db,
): Promise<AppliedMigration[]> {
  // node-postgres and PGlite both return { rows }.
  const exists = (await db.execute(
    sql`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS ok`,
  )) as unknown as { rows: { ok: boolean }[] };
  if (!exists.rows[0]?.ok) return [];
  const result = (await db.execute(
    sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`,
  )) as unknown as { rows: { hash: string; created_at: string | number }[] };
  return result.rows.map((r) => ({
    hash: r.hash,
    createdAt: Number(r.created_at),
  }));
}

/**
 * Throws unless the database has applied every migration in db/migrations.
 * The server checks this when it starts; it never migrates the database
 * itself, because many laptops share it (ADR-0007).
 */
export async function assertDatabaseUpToDate(db: Db): Promise<void> {
  const states = compareMigrations(
    readMigrationFiles(),
    await readAppliedMigrations(db),
  );
  const missing = states.filter(
    (s) => s.status !== 'applied' && s.status !== 'unknown',
  );
  if (missing.length > 0) {
    throw new Error(
      `The database is not up to date: ${missing
        .map((s) => `${s.tag} is ${s.status}`)
        .join(
          ', ',
        )}. Run \`npm run db:status\`, then \`npm run db:migrate\` (see docs/database.md).`,
    );
  }
  const unknown = states.filter((s) => s.status === 'unknown').length;
  if (unknown > 0) {
    console.warn(
      `> The database has ${unknown} migration(s) this version of AgentWatch does not have. A newer version migrated it; update this one.`,
    );
  }
}
