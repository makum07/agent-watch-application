<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# AgentWatch

A local Next.js app that reads Claude Code's `.claude` records and shows, reviews and improves multi-agent sessions. Domain terms are defined in `GLOSSARY.md`; architectural decisions are in `docs/adr/`. Follow `CODING_STANDARDS.md` (folder layout, import boundaries, data fetching, tests, formatting) and run `npm run check` before opening a pull request; CI runs it and the end-to-end tests (`npm run test:e2e`).

## Running

- Start with `npm run dev:server`. Plain `npm run dev` skips the WebSocket and background services, so live updates and edit approval silently stop working (ADR-0002).
- All data lives in one Postgres database (ADR-0007), and the server needs it to start: `npm run db:up` starts it in Docker, `npm run db:migrate` applies the migrations, and `DATABASE_URL` goes in `.env.local`. Every schema change is a new migration; read `docs/database.md` before changing `src/lib/db/schema/`.
- `npm run db:reset` erases everything in the local database, including feedback items and cycle history, which cannot be rebuilt from `.claude`, then applies the migrations again. Ask before running it.
- The server also needs `BETTER_AUTH_SECRET` (ADR-0008) and refuses to start without it.

## Sign-in

- Every page and every `/api/v2` route needs a signed-in user (ADR-0008). Wrap a new route handler in `withUser` from `src/lib/auth/current-user.ts`; `src/app/api/v2/routes-require-sign-in.test.ts` fails on one that is not. The only exception is `/api/v2/hooks/permission`, which accepts callers on this machine instead.
- Only `src/lib/auth/` imports Better Auth. Everything else uses the signed-in user's `{ id, email, name }` (`User` in `src/types/user.ts`).
- Server tests sign up users with `signUpTestUser()` from `src/testing/auth.ts`. UI tests start signed in as `testUser` from `src/testing/mocks/db.ts`.
- The end-to-end tests sign in: a Playwright setup project (`e2e/tests/auth.setup.ts`) signs up a fresh user and saves its cookie, so every test starts signed in. A test that must start signed out uses `test.use({ storageState: { cookies: [], origins: [] } })` and the helpers in `e2e/auth-helpers.ts`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `makum07/agent-watch-application`. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.
