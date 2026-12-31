import { loadEnvConfig } from '@next/env';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  compareMigrations,
  readAppliedMigrations,
  readMigrationFiles,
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

  const pool = new Pool({ connectionString: url });
  let states;
  try {
    states = compareMigrations(
      readMigrationFiles(),
      await readAppliedMigrations(drizzle({ client: pool })),
    );
  } finally {
    await pool.end();
  }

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
