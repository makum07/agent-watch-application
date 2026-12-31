# Postgres through Drizzle, with versioned migrations

AgentWatch is moving to one Postgres database, shared by the local app on every laptop and the hosted central app (epic B1-E2 on the roadmap). We use [Drizzle](https://orm.drizzle.team) for it: the schema is defined in TypeScript in `src/lib/db/schema/`, and drizzle-kit generates each change as a numbered SQL migration in `db/migrations/`, which is reviewed and committed like code.

We chose Drizzle over a query builder without a schema file (Kysely) and over raw SQL strings. With Drizzle, the current schema can be read in one place and checked against the migrations, and queries and their results are typed. Raw SQL is still available through its `sql` template where it is simpler. This settles decision D-05 (how one codebase uses the database).

The SQLite schema had grown as ordered `if (currentVersion < N)` blocks with ad-hoc column checks and repairs, so the history of a table was hard to follow. The Postgres schema starts from one baseline migration with today's tables in their final shape. From then on, every change is a new migration, and an applied migration is never edited. Old data is not moved, because AgentWatch is still in development.

## Consequences

- The app connects through `DATABASE_URL` alone. Locally that is Postgres in Docker (`docker-compose.yml`); in the cloud, the managed database.
- Migrations are applied by whoever deploys (`npm run db:migrate`), never by the app at startup. Many laptops share one database, so no single laptop may change its schema. The server only checks at startup that every migration is applied, and stops if not.
- Settings that describe one machine, such as its data source folders, stay in a file on that machine (`data/local-settings.json`), not in the shared database.
- drizzle-kit only applies migrations newer than the newest applied one. A migration generated on a branch before another was merged must be regenerated; `npm run db:status` flags it. Its other checks are described in `docs/database.md`.
- CI regenerates the migrations from the schema and fails on any difference, then applies them to a real Postgres twice.
- Unit and server tests run on PGlite, an in-memory Postgres, so they need no Docker; end-to-end tests use a separate database on the real Postgres.
- Calls to the database become asynchronous. Queries move one area at a time (B1-E2-7); until all have, the rest of the app keeps running on SQLite (ADR-0003). Once porting is finished, this ADR supersedes ADR-0003 (B1-E2-11).
