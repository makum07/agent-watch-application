import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { SIGNED_IN_STATE } from './e2e/auth-helpers';

// End-to-end tests run the real server against the fixture `.claude` folder in e2e/fixtures,
// on its own port and databases, so they never touch a developer's sessions or a running dev server.
const PORT = 3457;
// A Postgres database only these tests use; e2e/reset-data.mjs drops and recreates it.
// Defaults to the Docker database from docker-compose.yml (npm run db:up).
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgres://agentwatch:agentwatch@localhost:5433/agentwatch_e2e';

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    // Signs up a fresh user once; every other test starts signed in as them.
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: SIGNED_IN_STATE },
      dependencies: ['setup'],
    },
  ],
  webServer: {
    command: 'node e2e/reset-data.mjs && npx tsx server.ts',
    url: `http://localhost:${PORT}/api/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      CLAUDE_HOME: path.resolve('e2e/fixtures/claude-home'),
      DATABASE_URL,
      AGENTWATCH_DATA_DIR: path.resolve('e2e/.tmp'),
      // Keep the threshold monitor quiet during tests.
      ALERT_CHECK_INTERVAL_MS: '3600000',
      NEXT_DIST_DIR: '.next-e2e',
      // Sign-in (ADR-0008). A fixed secret is fine: the e2e database is thrown away each run.
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ??
        'e2e-only-secret-not-used-anywhere-else',
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      // Let the tests' example.com addresses sign up whatever .env.local allows.
      AGENTWATCH_ALLOWED_EMAIL_DOMAINS: '',
    },
  },
});
