import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { TestProject } from 'vitest/node';
import { MIGRATIONS_FOLDER } from '../lib/db/migration-status';

// Runs once before the server tests: migrates one in-memory Postgres and
// saves it as a snapshot. Each test file starts its own copy from the
// snapshot (setup-test-db.ts), which is much faster than migrating in
// every file.

declare module 'vitest' {
  export interface ProvidedContext {
    postgresSnapshot: string;
  }
}

export default async function setup(project: TestProject) {
  const client = new PGlite();
  await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });
  const snapshot = await client.dumpDataDir('gzip');
  await client.close();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-pg-'));
  const file = path.join(dir, 'migrated.tar.gz');
  fs.writeFileSync(file, Buffer.from(await snapshot.arrayBuffer()));
  project.provide('postgresSnapshot', file);

  return () => fs.rmSync(dir, { recursive: true, force: true });
}
