import { loadEnvConfig } from '@next/env';
import { Client } from 'pg';
import {
  compareMigrations,
  readMigrationFiles,
  type AppliedMigration,
} from '../src/lib/db/migration-status';

// `npm run db:status`: lists every migration in db/migrations and whether
// the database in DATABASE_URL has applied it. Exits with 1 when something
// needs fixing (see MigrationState in src/lib/db/migration-status.ts).

loadEnvConfig(process.cwd());

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. See docs/database.md.');
    process.exit(1);
  }

  const client = new Client({ connectionString: url });
  await client.connect();
  let applied: AppliedMigration[] = [];
  try {
    const exists = await client.query(
      `SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS ok`,
    );
    if (exists.rows[0].ok) {
      const result = await client.query<{ hash: string; created_at: string }>(
        'SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at',
      );
      applied = result.rows.map((r) => ({
        hash: r.hash,
        createdAt: Number(r.created_at),
      }));
    }
  } finally {
    await client.end();
  }

  const states = compareMigrations(readMigrationFiles(), applied);
  const { host, pathname } = new URL(url);
  console.log(`Database: ${host}${pathname}\n`);
  for (const s of states) {
    const created = new Date(s.when)
      .toISOString()
      .slice(0, 16)
      .replace('T', ' ');
    console.log(
      `  ${s.status.padEnd(13)} ${(s.tag ?? '(not in this branch)').padEnd(40)} created ${created} UTC`,
    );
  }

  const problems = states.filter(
    (s) => s.status !== 'applied' && s.status !== 'pending',
  );
  const pending = states.filter((s) => s.status === 'pending').length;
  console.log('');
  if (problems.length > 0) {
    console.log(
      'Fix the migrations marked above before migrating. See docs/database.md.',
    );
    process.exit(1);
  }
  console.log(
    pending > 0
      ? `${pending} pending: run \`npm run db:migrate\`.`
      : 'Up to date.',
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
