import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';
import checkFile from 'eslint-plugin-check-file';

// Server-only modules: they touch the file system, the database or child processes.
// Client code may import their types, never their values.
const serverOnlyModules = [
  '@/lib/db/*',
  '@/lib/services/*',
  '@/lib/parser/*',
  '@/lib/websocket/*',
  '@/lib/api/*',
  '@/lib/hooks/*',
  // Sign-in on the server; the browser side is @/lib/auth/auth-client.
  '@/lib/auth/auth',
  '@/lib/auth/current-user',
  '@/lib/auth/local-user',
  '@/lib/auth/session',
  '@/lib/sources',
  '@/lib/session-cost',
  '@/lib/pricing/pricebank',
  '@/config/env',
  '@/features/*/server/*',
  '../server/*',
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Import boundaries: code flows one way, shared -> features -> app.
  // See CODING_STANDARDS.md ("Architecture").
  {
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: [
                './src/lib',
                './src/types',
                './src/features',
                './src/components',
                './src/hooks',
                './src/store',
              ],
              from: './src/app',
              message:
                'Only Next.js routes live in app/; move shared code out instead of importing from it.',
            },
            {
              target: ['./src/lib', './src/types'],
              from: [
                './src/features',
                './src/components',
                './src/hooks',
                './src/store',
              ],
              message:
                'lib/ and types/ sit below the UI and must not import from it.',
            },
            {
              target: './src/types',
              from: './src/lib',
              message:
                'types/ holds plain declarations and imports nothing from lib/.',
            },
            {
              target: './src/components/ui',
              from: ['./src/components', './src/features', './src/store'],
              except: ['./ui'],
              message:
                'components/ui holds generic primitives with no app knowledge.',
            },
            {
              target: './src/components/shared',
              from: './src/components',
              except: ['./shared', './ui', './theme-toggle.tsx'],
              message: 'components/shared must not depend on a feature folder.',
            },
            {
              target: './src/components/shared',
              from: './src/features',
              message: 'components/shared must not depend on a feature folder.',
            },
            // Features never import each other; routes compose them. Add one zone per migrated feature.
            ...[
              'sources',
              'alerts',
              'sessions',
              'agents',
              'session-analytics',
              'execution-analysis',
              'feedback',
              'skills',
              'workspace',
              'auth',
            ].map((feature) => ({
              target: './src/features/' + feature,
              from: './src/features',
              except: ['./' + feature],
              message:
                'A feature must not import another feature; compose them in the route instead.',
            })),
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/components/**',
      'src/features/*/components/**',
      'src/features/*/api/**',
      'src/hooks/**',
      'src/store/**',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: serverOnlyModules,
              allowTypeImports: true,
              message:
                'Server-only module: client code may import its types only (use `import type`).',
            },
          ],
        },
      ],
    },
  },
  // File and folder names are kebab-case (bulletproof-react). Next.js route folders such as
  // [id] and (group) follow the router's own conventions instead.
  {
    files: ['src/**/*'],
    plugins: { 'check-file': checkFile },
    rules: {
      'check-file/filename-naming-convention': [
        'error',
        { '**/*.{ts,tsx}': 'KEBAB_CASE' },
        { ignoreMiddleExtensions: true },
      ],
      'check-file/folder-naming-convention': [
        'error',
        { 'src/!(app)/**/': 'KEBAB_CASE' },
      ],
    },
  },
  // Prettier owns formatting; turn off the lint rules that would fight it. Keep this last.
  prettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // End-to-end test output.
    '.next-e2e/**',
    'test-results/**',
    'playwright-report/**',
  ]),
]);

export default eslintConfig;
