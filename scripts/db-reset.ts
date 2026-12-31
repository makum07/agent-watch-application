import { loadEnvConfig } from '@next/env';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { MIGRATIONS_FOLDER } from '../src/lib/db/migration-status';

// `npm run db:reset`: erases everything in the database in DATABASE_URL,
// including feedback and cycle history that cannot be rebuilt from .claude,
// then applies the migrations to leave an empty, up-to-date database.

loadEnvConfig(process.cwd());

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. See docs/database.md.');
    process.exit(1);
  }

  // The client works out the host it would connect to (from the URL, a
  // `?host=` parameter or PGHOST) without connecting, so the check below sees
  // the same host the reset would use.
  const client = new Client({ connectionString: url });
  if (!LOCAL_HOSTS.has(client.host)) {
    console.error(
      `Refusing to reset the database on "${client.host}": npm run db:reset only works on a local database (localhost, 127.0.0.1 or ::1), so it can never wipe a shared one.`,
    );
    process.exit(1);
  }

  await client.connect();
  try {
    const tables = await client.query<{ name: string }>(
      `SELECT table_name AS name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    );
    const erased: { name: string; rows: number }[] = [];
    for (const { name } of tables.rows) {
      const count = await client.query<{ n: string }>(
        `SELECT count(*) AS n FROM public."${name.replaceAll('"', '""')}"`,
      );
      erased.push({ name, rows: Number(count.rows[0].n) });
    }

    await client.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
    await client.query('CREATE SCHEMA drizzle');
    await migrate(drizzle({ client }), {
      migrationsFolder: MIGRATIONS_FOLDER,
    });

    console.log(`Database: ${client.host}:${client.port}/${client.database}\n`);
    const nonEmpty = erased.filter((t) => t.rows > 0);
    if (nonEmpty.length === 0) {
      console.log('  It held no rows.');
    }
    for (const t of nonEmpty) {
      console.log(
        `  erased ${String(t.rows).padStart(8)} row(s) from ${t.name}`,
      );
    }
    console.log(
      `\nErased ${erased.length} table(s), then applied the migrations. The database is empty and up to date.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
