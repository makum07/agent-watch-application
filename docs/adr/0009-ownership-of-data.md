# Every record belongs to a user

Since sign-in (ADR-0008), several people use one AgentWatch database: one laptop each today, the hosted central app later. Rows must say whose they are, so each person sees only their own, and so a later step can share some of them with a team on purpose. This settles decision D-07 on the roadmap (B1-E3-4, and the isolation part of B1-E3-8).

## The owner column

These tables have a `user_id` column that references `"user".id`, with an index:

| Table | Owned how |
|---|---|
| `conversations` (sessions) | The user who indexed the session first. |
| `session_history` | The user who opened the session. |
| `workspace_snapshots` | The session's owner, copied onto each snapshot (see below). |
| `feedback_items`, `improvement_cycles`, `execution_analysis_cycles` | The user who created them, on a session of theirs. |
| `skill_analysis_cycles`, `skill_context_files`, `project_context_files` | The user who started the analysis or uploaded the document. |
| `threshold_alerts` | The local user the threshold monitor filed it for (ADR-0008). |
| `user_preferences` | Its primary key is now (`user_id`, `key`): each user has their own settings. |

`user_id` is nullable in the database only because rows written before this change have no owner until they are claimed (below). Nothing writes a NULL owner any more. A primary key column cannot be NULL, so the preferences saved before this change wait in a separate table, `unclaimed_preferences`, instead.

`workspace_snapshots` is owned through its session, but carries `user_id` too. Snapshots are saved with an id the browser chooses and read by session id, so a column of their own lets every query check the owner in one condition, without a join to `session_history`. Saving a snapshot still requires the session to be in the user's history.

The tables that hang off a session (`agents`, `artifacts`, `timeline_events`, `message_search`, `skill_executions`) have no owner column: they are an index rebuilt from the records, and are read through a join to the session's `conversations` row.

## The rule for every query

**Every write sets `user_id`; every read filters by the signed-in user.**

- Route handlers get the user from `withUser` and pass `user.id` down. Every service function that takes the id of a session, cycle, feedback item, skill, document or alert takes `userId` before it, and checks ownership in the same query (`src/lib/db/ownership.ts` has the session condition). No module keeps "the current user" in hidden state. `src/app/api/v2/services-check-ownership.test.ts` walks the service folders and fails on a function that takes an id without `userId`.
- A row that is not the user's is **not found**: the route answers 404, exactly as for an id that does not exist, so guessing another user's id reveals nothing.
- **A session id is unique across the database.** The first user to index a session owns it. If another account on the same machine opens the same session, it is not found for them, and their indexing never overwrites the owner's rows. Lists of the sessions found on disk leave out the ones another user owns.
- **Background work** has no request. The threshold monitor runs as the local user (ADR-0008): it reads their thresholds and Teams webhook, files alerts under them, and skips sessions another user owns.
- **The WebSocket.** `server.ts` attaches the signed-in user to each `/ws` connection when it upgrades. `WsServer` has no broadcast to everyone: `sendToUser(userId, event)` sends an event only to that user's connections. Cycle runners send to the user who started the cycle, alert changes to the alert's owner, and edit-approval requests to the user whose improvement is running. Messages from a browser arrive with the sender's user id, and only the user who started a cycle can approve its edits.

## Claiming the data that existed before

At sign-in, inside Better Auth's session-create hook, AgentWatch reads this machine's `localUserId` **before** recording the new one. If there is none, this is the first sign-in on the machine, and in one transaction it gives every unowned row to this user:

- tables with a `source_id` (`conversations`, `session_history`, `project_context_files`): only rows from this machine's data sources;
- the other owned tables: every unowned row;
- `unclaimed_preferences`: moved into the user's preferences.

Then it records the user as `localUserId`. Later sign-ins, by the same or another user, claim nothing, and rows still unowned stay invisible to everyone. Nothing is deleted.

## Skills, for now

A skill row (`skills`) is not owned: it is keyed by data source, project and name, and shared by everyone whose sessions ran it. Its scope (Local Project or Registered Project) arrives with D-11 in step 6. Until then:

- **A user can see a skill when one of their sessions ran it, or they created an analysis cycle or a context document for it** (`src/features/skills/server/skill-visibility.ts`). A skill they cannot see is not found.
- What they see of it is their own: their executions, the feedback and improvement cycles on their sessions, their analysis cycles (numbered per user) and their documents.
- A skill sync rebuilds the executions of the user's own sessions only.
- Known limit: the skill's settings (description, self-healing mode and threshold, version) are on the shared row, so everyone who can see the skill shares them. They are settings, not anyone's records, and step 6 gives each scope its own skill row.

## What changes with teams (steps 5 and 6)

The rule gains one exception: data deliberately shared through a Registered Project's team (D-10). Skills of a registered project, with their feedback, analyses and the session index rows their executions point to, will be visible to the project's members; everything else stays filtered by `user_id`. Sessions stay private to their owner even inside a team (Q-06). Because every query already goes through a service that takes the user, the sharing check is added in those services, next to the ownership check, without touching the routes.

## Consequences

- A user who deletes their account cannot be removed while they own rows: the foreign keys have no `ON DELETE` action, so no data disappears silently. Delete or reassign their rows first.
- Who owns a session nobody has opened yet is decided by whoever indexes it first: opening it, a search (which indexes a few unopened sessions), the patterns view or a skill sync. On one person's laptop that is always them. When two accounts share a machine, step 3 (Local Projects, D-09) replaces this with an explicit scan per user and data source.
- The threshold monitor and edit approval only make sense on the local app, where the local user is the person at the keyboard.
