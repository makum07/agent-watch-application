# Coding standards

How code in AgentWatch is written. ESLint, TypeScript and Vitest enforce what they can; this file covers the rest. Run `npm run check` before opening a pull request.

## Vocabulary

Name things with the terms in `GLOSSARY.md`: a `FeedbackItem`, not a `comment`; a `Cycle`, not an `iteration`. When a concept has no glossary term yet, add the term in the same pull request.

## Architecture

The structure follows [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md): code is grouped by feature, and dependencies point one way, **shared → features → app**. ADR-0006 records the decision and the migration plan.

| Layer | Today | Target | May import |
|---|---|---|---|
| Routes | `app/` | `src/app/` | everything below |
| Features | `components/<area>/`, `store/`, `hooks/`, `lib/services/` | `src/features/<feature>/` | shared layers only |
| Shared UI | `components/ui/`, `components/shared/` | `src/components/` | `lib/utils`, `hooks/` |
| Shared logic and types | `lib/`, `types/` | `src/lib/`, `src/types/` | `lib/`, `types/` |

ESLint (`import/no-restricted-paths` in `eslint.config.mjs`) enforces the rules below.

- `app/` holds routes and route handlers only. Nothing imports from it.
- `lib/` and `types/` never import UI code (`components`, `hooks`, `store`).
- `components/ui/` holds generic primitives with no knowledge of AgentWatch.
- `components/shared/` never imports a feature folder.
- A feature never imports from another feature. When a screen needs two features (the workspace's panes do), compose them in the route, or pass the other feature's component in as a prop.

Inside a feature, use only the folders the feature needs: `api/` (fetch functions), `components/`, `hooks/`, `stores/`, `types/`, `utils/` and `server/` (code that runs only on the server). Import files directly, by path. Index files that re-export a folder (barrel files) slow builds and hide dependencies.

## Server and client

- Code that touches the file system, SQLite, child processes or the WebSocket server is **server-only**: `lib/db`, `lib/services`, `lib/parser`, `lib/websocket`, `lib/api`, `lib/hooks`, `lib/sources`, `lib/session-cost`, `lib/pricing/pricebank`. Client code (`components`, `hooks`, `store`) may import its types with `import type`, never its values. ESLint enforces this.
- Route handlers stay thin: read the request, call a service, and return `NextResponse.json`. Business logic belongs in a service, where it can be tested without HTTP.
- A route handler reports failure as `{ error }` with a 4xx or 5xx status.

## React

- One component per file, as a named export. Filenames are kebab-case (`session-card.tsx`).
- Derive values during render instead of copying props or fetched data into state with `useEffect` (`react-hooks/set-state-in-effect`).
- Shared client state lives in a zustand store owned by its feature. State used by one component stays local.
- Split a component when it passes about 300 lines or holds more than one tab or panel. Several current files are far over this limit; split them when you touch them.

## TypeScript

- `strict` is on. Use `unknown` and narrow it, instead of `any`.
- Use `import type` for type-only imports.
- Types used by one feature live in that feature. Domain types shared across features (`Session`, `Agent`, `FeedbackItem`) live in `types/`.

## Errors

Catch an error only where there is a sensible fallback, and add a comment saying why the fallback is safe (for example, the parser skips a malformed JSONL line so that one bad line does not hide a whole session). Everywhere else, let it propagate to the route handler.

## Tests

- Vitest. Put a test next to the file it covers, named `<file>.test.ts`.
- Test behaviour through a module's exported functions. For code that reads files, write real temporary files (see `lib/parser/jsonl-parser.test.ts`) instead of mocking `fs`.
- New logic in `lib/` comes with tests. Bug fixes come with a test that fails without the fix.

## Lint suppressions

`eslint-suppressions.json` lists lint errors that existed before the rules were turned on. ESLint fails on any new error, so the list can only shrink. Never edit the file by hand. After fixing suppressed errors, run `npx eslint . --prune-suppressions` and commit the smaller file.

## Comments

Write a comment when the reason is not visible in the code: a workaround, a format quirk in Claude Code's records, a decision. A comment that repeats what the code says is noise.
