# The database

AgentWatch keeps all its data in one Postgres database, and reaches it through [Drizzle](https://orm.drizzle.team) (ADR-0007). It holds two kinds of data:

- an index built from the `.claude` records (sessions, agents, artifacts, timelines, search), which can be rebuilt at any time;
- data only AgentWatch has (feedback items, improvement cycles, skill analysis, threshold alerts, preferences), which cannot;
- the people who can sign in, in Better Auth's tables (see "Sign-in tables" below).

Each row of the first two kinds belongs to one user (see "Who owns each row" below).

The app needs Postgres to start: run the steps below once before `npm run dev:server`.

The app connects through a single setting, `DATABASE_URL`. Locally it points at Postgres in Docker; in the cloud it points at the managed database. Nothing else changes between the two.

## Where things are

| What | Where |
|---|---|
| The schema: one TypeScript file per area | `src/lib/db/schema/` |
| The migrations: numbered SQL files, applied in order | `db/migrations/` |
| drizzle-kit's record of the schema after each migration (generated, never edit by hand) | `db/migrations/meta/` |
| Which migrations a database has applied | the `drizzle.__drizzle_migrations` table in that database |
| The connection | `src/lib/db/client.ts` |
| Local Postgres | `docker-compose.yml` |
| Settings that describe this machine, such as its data source folders (not in the database) | `data/local-settings.json` |

## Running Postgres locally

You need Docker Desktop running.

```bash
npm run db:up        # start Postgres on localhost:5433
npm run db:migrate   # apply the migrations
npm run db:status    # list the migrations and whether each is applied
```

Add this line to `.env.local` (it is also in `.env.local.example`):

```env
DATABASE_URL=postgres://agentwatch:agentwatch@localhost:5433/agentwatch
```

The port is 5433, not Postgres's usual 5432, so it does not clash with a Postgres installed on your machine. Set `POSTGRES_PORT` to change it, and change `DATABASE_URL` to match.

`npm run db:down` stops the container and keeps the data. `docker compose down -v` deletes the data too, so the next `db:migrate` starts from an empty database.

### Starting again from an empty database

```bash
npm run db:reset
```

This erases **everything** in the database in `DATABASE_URL` and applies the migrations again, and prints how many rows it erased from each table. That includes feedback items and cycle history, which cannot be rebuilt from `.claude`; sessions are indexed again the next time you open them. It only works on a local database (`localhost`, `127.0.0.1` or `::1`) and refuses any other host, so it can never wipe the shared cloud database.

## Using the cloud database

Set `DATABASE_URL` to the cloud database's connection string, then run `npm run db:status` and `npm run db:migrate` against it.

Migrations are applied on purpose, by whoever deploys, never by the app when it starts. Many laptops will connect to the same database, and a laptop running a newer branch must not change the schema for everyone else. Instead, the server checks at start-up that the database has every migration it knows, and stops with the command to run when one is missing.

The folders of a machine's data sources (added in the Data Sources panel on the home page) are not stored in the database: one laptop's folders mean nothing on another. They are in `data/local-settings.json` on each machine; set `AGENTWATCH_DATA_DIR` to keep that file elsewhere.

## Changing the schema

Every change to the database goes through a migration, so the history of the schema is the list of files in `db/migrations/`, in order.

1. Change the tables in `src/lib/db/schema/`.
2. Generate the migration, with a name that says what changes:
   ```bash
   npm run db:generate -- --name add_owner_columns
   ```
   If drizzle-kit asks whether a column was renamed or replaced, answer carefully: a rename keeps the data, a replacement drops it.
3. Read the generated SQL file. It is what will run on the cloud database.
4. Run `npm run db:migrate` and `npm run db:status` locally.
5. Commit the schema change, the SQL file and the `meta/` changes in the same pull request.

For a change the schema cannot express, such as filling a new column from existing data, generate an empty migration and write the SQL yourself:

```bash
npm run db:generate -- --custom --name backfill_project_ids
```

### Rules

- **Never edit or delete a migration once it is merged.** A database that already applied it keeps the old SQL, and `db:status` reports the file as `changed`. To undo or fix a change, add a new migration.
- **One change per migration.** A small, well-named file is easier to review and easier to understand later.
- **Keep the schema and the migrations in step.** CI regenerates the migrations from the schema and fails if anything is missing.

### When another migration is merged before yours

drizzle-kit numbers migrations in the order they are generated, and only applies migrations newer than the newest one a database has. If someone merges a migration while yours is still in review:

1. Delete your unmerged migration with `npx drizzle-kit drop` (it removes the SQL file and its `meta/` entries).
2. Merge `cloud-agentwatch` into your branch.
3. Generate your migration again.

Do the same when `meta/_journal.json` has a merge conflict. If you forget, `db:status` reports your migration as `out-of-order` instead of letting it be skipped silently.

## What `db:status` reports

| Status | Meaning | What to do |
|---|---|---|
| `applied` | The database has this migration, with the same SQL as the file. | Nothing. |
| `pending` | Not applied yet. | `npm run db:migrate` |
| `changed` | Applied, but the file was edited afterwards. | Restore the file and put the change in a new migration. |
| `out-of-order` | Not applied, and older than the newest applied migration, so `db:migrate` would skip it. | Regenerate it (see above). |
| `unknown` | Applied from a branch that has a migration this branch does not. | Merge that branch's migration in before migrating. |

`db:status` exits with an error for the last three.

## How the schema differs from the old SQLite one

Before ADR-0007, AgentWatch kept one SQLite file per data source (ADR-0003). This section is for anyone who knew that version.

The first migration, `0000_baseline`, creates the tables in their final shape, replacing the twenty or so SQLite schema steps and repairs. No data was moved: the Postgres database starts empty, and old `data/*.db` files are no longer read (you can delete them).

- **One database for every data source.** Tables that lived in a per-source file carry a `source_id` column instead: `conversations`, `session_history`, `skills` and `project_context_files`. The other tables belong to one of these through a session or skill id. Preferences and threshold alerts are not tied to a source; since ADR-0009 they belong to a user.
- **Real types.**
  - Flags are `boolean`, not `0` and `1`.
  - JSON values are `jsonb`, not text.
  - Times stay epoch milliseconds (`bigint`), so the code can keep using `Date.now()`.
- **Search.** SQLite's FTS5 tables are replaced:
  - `session_history.search_vector` (title, summary, project and tags) replaces `session_history_fts`.
  - The `message_search` table replaces `message_fts`.
  - Both use Postgres full-text search with no stemming, like FTS5's default.
- **Dropped.**
  - `digest_runs`: nothing reads or writes it.
  - `schema_version`: Drizzle's migrations table replaces it.

## Sign-in tables

Sign-in (ADR-0008) uses [Better Auth](https://www.better-auth.com), which keeps its data in four tables, created by the `0001_auth` migration from `src/lib/db/schema/auth.ts`. Only `src/lib/auth/` reads or writes them; the rest of the app refers to a person by `user.id` alone.

| Table | One row per | Notes |
|---|---|---|
| `user` | person who can sign in | `email` is unique and lower case. `email_verified` stays false: there is no mail server. |
| `session` | signed-in browser | `token` is the value of the `agentwatch.session_token` cookie. Deleted on sign-out; expires after 7 days without use. |
| `account` | way a user signs in | `provider_id` `credential` holds the password hash in `password`. A single sign-on provider would add its own rows. |
| `verification` | short-lived token, such as for a password reset | Unused for now. |

Unlike the rest of the schema, their times are `timestamptz` rather than epoch milliseconds, because Better Auth reads and writes them as dates. Deleting a user deletes their sessions and accounts (`ON DELETE CASCADE`).

To remove a test user who has no data yet from a local database:

```sql
DELETE FROM "user" WHERE email = 'someone@example.com';
```

A user who owns rows (see "Who owns each row" below) cannot be deleted this way: the owner columns have no `ON DELETE` action, so no one's data disappears with an account by accident. Delete or reassign their rows first.

## Who owns each row

Every record belongs to a user (ADR-0009). The `0002_ownership` migration added a `user_id` column, referencing `"user".id` and indexed, to these tables:

| Table | Owner |
|---|---|
| `conversations` | The user who indexed the session first. A session id is unique, so another user's copy of the same session is not found for them. |
| `session_history` | The user who opened the session. |
| `workspace_snapshots` | The session's owner, copied onto each snapshot so queries need no join. |
| `feedback_items`, `improvement_cycles`, `execution_analysis_cycles` | The user who created them, on a session of theirs. |
| `skill_analysis_cycles`, `skill_context_files`, `project_context_files` | The user who started the analysis or uploaded the document. |
| `threshold_alerts` | The local user the threshold monitor filed it for. |
| `user_preferences` | One row per user and key: the primary key is (`user_id`, `key`). |

- Every write sets `user_id` and every read filters by the signed-in user, in the services (`src/lib/db/ownership.ts`). Another user's row is not found: the API answers 404.
- `agents`, `artifacts`, `timeline_events`, `message_search` and `skill_executions` have no owner column. They are rebuilt from the records and read through their session's `conversations` row.
- `skills` is not owned yet: a user sees a skill when one of their sessions ran it or they created an analysis cycle or document for it, and sees only their own executions, feedback, cycles and documents of it. Skills get a scope in step 6 (D-11).
- `user_id` is nullable only for rows written before the migration. The first sign-in on a machine claims them: rows from that machine's data sources where the table has `source_id`, every unowned row in the other tables. Unowned rows are invisible until then, and stay invisible to everyone after it.
- `unclaimed_preferences` (`key`, `value`, `updated_at`) holds the preferences saved before the migration, because a primary key column cannot be NULL. The first sign-in moves them into that user's preferences and empties it; nothing else writes to it.

## Tests

- **Unit and server tests** (`npm test`) need no Docker. Before they run, `src/testing/global-setup-postgres.ts` migrates an in-memory Postgres (PGlite) and saves it. Each test file that uses the database gets its own copy of it.
- **End-to-end tests** (`npm run test:e2e`) use the Docker Postgres. `e2e/reset-data.mjs` drops and recreates a separate database, `agentwatch_e2e`, and applies the migrations, so they never touch your data. Set `E2E_DATABASE_URL` to use another server; the database name must end in `_e2e`.
