import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node e2e/reset-data.mjs && npx tsx server.ts',
    url: `http://localhost:${PORT}/api/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      CLAUDE_HOME: path.resolve('e2e/fixtures/claude-home'),
      CLAUDE_DB_PATH: path.resolve('e2e/.tmp/agentwatch.db'),
      DATABASE_URL,
      AGENTWATCH_DATA_DIR: path.resolve('e2e/.tmp'),
      // Keep the threshold monitor quiet during tests.
      ALERT_CHECK_INTERVAL_MS: '3600000',
      NEXT_DIST_DIR: '.next-e2e',
    },
  },
});
