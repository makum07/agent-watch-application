import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inject } from 'vitest';

// Each test file gets its own throwaway folder and database, so tests never
// touch the developer's files or the Docker Postgres, and parallel workers
// never race on migrations.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-test-'));

// Point the default data source at an empty folder, so code that scans for
// sessions never reads the developer's real ~/.claude, and keep this
// machine's local settings out of the developer's data folder.
process.env.CLAUDE_HOME = path.join(dir, 'claude-home');
fs.mkdirSync(path.join(process.env.CLAUDE_HOME, 'projects'), {
  recursive: true,
});
process.env.AGENTWATCH_DATA_DIR = path.join(dir, 'data');
// Sign-in (src/lib/auth) refuses to start without a secret; any value does here.
process.env.BETTER_AUTH_SECRET ??= 'test-secret-that-is-at-least-32-characters';

// The database (ADR-0007): an in-memory PGlite,
// started from the migrated snapshot global-setup-postgres.ts saved, and only
// when a test first uses the database. Imported here, not at the top,
// because the client reads the env settings above when it loads.
const snapshot = inject('postgresSnapshot');
const [{ PGlite }, { drizzle }, { setDb }] = await Promise.all([
  import('@electric-sql/pglite'),
  import('drizzle-orm/pglite'),
  import('@/lib/db/client'),
]);
setDb(() =>
  drizzle({
    client: new PGlite({
      loadDataDir: new Blob([fs.readFileSync(snapshot)]),
    }),
    casing: 'snake_case',
  }),
);
