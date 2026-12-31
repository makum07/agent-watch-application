# One local SQLite database per data source

**Superseded by [ADR-0007](0007-postgres-with-drizzle-and-versioned-migrations.md).** AgentWatch now keeps all its data in one Postgres database. This record is kept as history.

State is kept in SQLite through `better-sqlite3`, in `data/agentwatch.db` for the default data source and `data/agentwatch-<sourceId>.db` for each other one. It holds two kinds of data: an index derived from the JSONL records (sessions, agents, artifacts, timeline events) that can be rebuilt at any time, and data only AgentWatch owns (feedback items, cycles, skills, alerts, preferences) that cannot. AgentWatch is a single-user local tool, so an embedded synchronous database beats running a server. One file per source keeps sessions from different machines or distros from mixing.

## Consequences

- `npm run db:reset` deletes the derived index **and** all feedback and cycle history.
- `better-sqlite3` is a native module; it must be rebuilt (`npm run rebuild-native`) after a Node version change.
- Schema changes are ordered `if (currentVersion < N)` blocks in `src/lib/db/database.ts`, tracked in `schema_version`.
