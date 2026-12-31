// Gives each end-to-end run empty databases, so tests start from the fixture sessions only:
// a fresh e2e/.tmp folder for SQLite and local settings, and a freshly migrated Postgres
// database. playwright.config.ts sets DATABASE_URL to a database used only by these tests.
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

fs.rmSync(path.resolve('e2e/.tmp'), { recursive: true, force: true });
fs.mkdirSync(path.resolve('e2e/.tmp'), { recursive: true });

const url = new URL(process.env.DATABASE_URL ?? '');
const name = decodeURIComponent(url.pathname.slice(1));
// This drops the database, so refuse anything that is not clearly the test one.
if (!/^[a-z0-9_]+_e2e$/.test(name)) {
  console.error(
    `Refusing to reset "${name}": the end-to-end database's name must end in _e2e.`,
  );
  process.exit(1);
}

const server = new URL(url);
server.pathname = '/postgres';
const admin = new pg.Client({ connectionString: server.toString() });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await admin.query(`CREATE DATABASE "${name}"`);
await admin.end();

const pool = new pg.Pool({ connectionString: url.toString() });
await migrate(drizzle({ client: pool }), {
  migrationsFolder: path.resolve('db/migrations'),
});
await pool.end();
console.log(`Reset ${name} and applied the migrations.`);
