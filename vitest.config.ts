import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const alias = { '@': path.resolve(__dirname, 'src') };

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    projects: [
      {
        // Server code, api/ functions and pure logic, against a throwaway database.
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          globalSetup: ['src/testing/global-setup-postgres.ts'],
          setupFiles: ['src/testing/setup-test-db.ts'],
          // Each file starts its own PGlite and signing up hashes a password
          // (scrypt); with every file running at once that can pass five
          // seconds on a laptop, which failed tests at random.
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        // Components, rendered in jsdom against MSW handlers.
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['src/testing/setup-tests.ts'],
        },
      },
    ],
  },
});
