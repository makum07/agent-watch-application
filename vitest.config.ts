import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // Keep tests off the developer's real data/agentwatch.db.
    env: { CLAUDE_DB_PATH: path.join(os.tmpdir(), `agentwatch-test-${process.pid}`, 'agentwatch.db') },
  },
});
