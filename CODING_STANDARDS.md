# Coding standards

How code in AgentWatch is written. ESLint, TypeScript and Vitest enforce what they can; this file covers the rest. Run `npm run check` before opening a pull request.

## Vocabulary

Name things with the terms in `GLOSSARY.md`: a `FeedbackItem`, not a `comment`; a `Cycle`, not an `iteration`. When a concept has no glossary term yet, add the term in the same pull request.

## Architecture

The structure follows [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md): code is grouped by feature, and dependencies point one way, **shared → features → app**. ADR-0006 records the decision and the migration plan.

All code lives under `src/`. `src/store/` holds the two stores several features share: the session being viewed (`session-store.ts`) and the workspace layout (`workspace-store.ts`, which agent and analytics views use to open tabs and close panes). Treat them as shared state; a store only one feature uses belongs in that feature's `stores/`.

| Layer | Folder | May import |
|---|---|---|
| Routes | `src/app/` | everything below |
| Features | `src/features/<feature>/` | shared layers only |
| Shared UI | `src/components/ui/`, `src/components/shared/` | `src/lib/utils`, `src/hooks/` |
| Shared state and hooks | `src/store/`, `src/hooks/` | `src/lib/`, `src/types/` |
| Shared logic and types | `src/lib/`, `src/types/` | `src/lib/`, `src/types/` |

ESLint (`import/no-restricted-paths` in `eslint.config.mjs`) enforces the rules below.

- `src/app/` holds routes and route handlers only. Nothing imports from it.
- `src/lib/` and `src/types/` never import UI code (features, `components`, `hooks`, `store`).
- `src/components/ui/` holds generic primitives with no knowledge of AgentWatch.
- `src/components/shared/` never imports a feature.
- A feature never imports from another feature. When a screen needs two features, compose them in the route: a page view next to the route (`src/app/home-client.tsx`) renders one feature and passes the other's components in as props (`SessionBrowser` takes `navbarRight` and `renderSourceSettings`). Shared UI takes feature content the same way: the navbar has a `search` slot instead of importing the session search, and the workspace takes a `renderTab` function that the route maps to each feature's view (`src/app/session/[id]/workspace/workspace-tabs.tsx`). Each migrated feature gets its own zone in `eslint.config.mjs`.

Inside a feature, use only the folders the feature needs: `api/` (see "Data fetching"), `components/`, `hooks/`, `stores/`, `types/`, `utils/` and `server/` (code that runs only on the server). `src/features/sources/` is the reference example. Import files directly, by path. Index files that re-export a folder (barrel files) slow builds and hide dependencies.

Infrastructure that many features use stays shared in `src/lib/`, even when one feature seems to own its concept: `src/lib/sources.ts` resolves the active data source for every route handler, so it is not part of the `sources` feature.

## Data fetching

Client code calls AgentWatch's own routes the bulletproof-react way:

- Every request goes through `api` in `src/lib/api-client.ts`. It throws an `ApiError` carrying the route's `{ error }` message and status.
- A feature's `api/` folder has one file per endpoint, named for the operation: `get-sources.ts`, `create-source.ts`, `delete-source.ts`. A query file exports the fetcher (`getSources`), its query options (`getSourcesQueryOptions`) and a hook (`useSources`). A mutation file exports the fetcher, its zod input schema when it takes user input, and a hook (`useCreateSource`) that invalidates the queries it changes.
- Components read server data through these hooks, never with `fetch` in an effect. Shared defaults (`staleTime: 0`, so live data refetches on every mount; no retries; no refetch on window focus) live in `src/lib/react-query.ts`; `src/app/provider.tsx` supplies the client.
- Forms use react-hook-form with the mutation's zod schema.
- When the server pushes a change over the WebSocket, invalidate the affected query instead of refetching by hand.

## Configuration

- Server settings come from `env` in `src/config/env.ts`, which validates them with zod at startup. Add a new setting to its schema and to `.env.local.example`; never read `process.env` directly for app settings.
- Build page links with `paths` from `src/config/paths.ts`.

## Database

The schema lives in `src/lib/db/schema/` and changes only through a new migration in `db/migrations/`, generated with `npm run db:generate -- --name <change>`. Never edit a merged migration. `docs/database.md` explains the steps and the rules.

## Server and client

- Code that touches the file system, the database, child processes or the WebSocket server is **server-only**: `src/config/env.ts`; in `src/lib/`, the `db`, `services`, `parser`, `websocket`, `api` and `hooks` folders and `sources`, `session-cost` and `pricing/pricebank`; and every feature's `server/` folder. Client code (components, a feature's `api/`, `hooks`, `store`) may import its types with `import type`, never its values. ESLint enforces this.
- Route handlers stay thin: read the request, call a service, and return `NextResponse.json`. Business logic belongs in a service, where it can be tested without HTTP.
- Every `/api/v2` route handler is wrapped in `withUser` (`src/lib/auth/current-user.ts`), which answers 401 without a signed-in user and passes the user in. Only `src/lib/auth/` imports Better Auth (ADR-0008).
- A route handler reports failure as `{ error }` with a 4xx or 5xx status.

## React

- One component per file, as a named export. Filenames are kebab-case (`session-card.tsx`).
- Derive values during render instead of copying props or fetched data into state with `useEffect` (`react-hooks/set-state-in-effect`).
- Shared client state lives in a zustand store owned by its feature. State used by one component stays local.
- Split a component when it passes about 300 lines or holds more than one tab or panel. Several current files are far over this limit; split them when you touch them.

## TypeScript

- `strict` is on. Use `unknown` and narrow it, instead of `any`.
- Use `import type` for type-only imports.
- Types used by one feature live in that feature. Domain types shared across features (`Session`, `Agent`, `FeedbackItem`) live in `src/types/`.

## Errors

Catch an error only where there is a sensible fallback, and add a comment saying why the fallback is safe (for example, the parser skips a malformed JSONL line so that one bad line does not hide a whole session). Everywhere else, let it propagate to the route handler.

## Tests

Put a test next to the file it covers. Vitest runs two projects (`vitest.config.ts`):

- **server** (`*.test.ts`, Node): server code, `src/lib/` and other logic, tested through exported functions. Each test file gets its own in-memory Postgres (PGlite) and an empty `.claude` folder (`src/testing/setup-test-db.ts`), never the Docker database or your real sessions. For code that reads files, write real temporary files (see `src/lib/parser/jsonl-parser.test.ts`) instead of mocking `fs`.
- **ui** (`*.test.tsx`, jsdom): components and hooks, rendered with `renderApp` from `src/testing/test-utils.tsx` against MSW handlers in `src/testing/mocks/handlers/`, which mirror the routes and read an in-memory `db` reset before each test. Test what a person sees and does (Testing Library queries by role, label and text), not implementation details.

End-to-end tests (`e2e/tests/`, Playwright) run the real server in headless Chromium against the fixture `.claude` folder in `e2e/fixtures/`: `npm run test:e2e`. CI runs them in a separate job.

New logic comes with tests; a new endpoint comes with its MSW handler; bug fixes come with a test that fails without the fix.

## Formatting and names

- Prettier formats everything (`.prettierrc`); `npm run format` rewrites, and `npm run check` fails on unformatted files. ESLint leaves formatting to Prettier.
- File and folder names under `src/` are kebab-case, enforced by ESLint. Next.js route folders (`[id]`) follow the router's conventions.
- A pre-commit hook (Husky + lint-staged, installed by `npm install`) fixes and formats the staged files and type-checks the project.

## Lint suppressions

`eslint-suppressions.json` lists lint errors that existed before the rules were turned on. ESLint fails on any new error, so the list can only shrink. Never edit the file by hand. After fixing suppressed errors, run `npx eslint . --prune-suppressions` and commit the smaller file.

## Comments

Write a comment when the reason is not visible in the code: a workaround, a format quirk in Claude Code's records, a decision. A comment that repeats what the code says is noise.
