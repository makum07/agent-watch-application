# AgentWatch

AgentWatch reads the session records Claude Code already writes under a `.claude` folder and turns them into a browsable view of multi-agent runs, plus a loop for giving feedback on those runs and improving the skills and agents behind them.

## Language

### Recorded runs

**Data Source**:
One `.claude` folder AgentWatch reads from (the default `~/.claude`, a WSL distro's, Claude Desktop's). All sources share one database; the rows that belong to a source carry its id in a `source_id` column.
_Avoid_: source path, Claude home, environment

**Session**:
One complete Claude Code run, identified by the root conversation's id; the unit everything else hangs off.
_Avoid_: run, execution, workflow run

**Conversation**:
One JSONL transcript file under a project folder. A session has one root conversation plus one per subagent.
_Avoid_: transcript, log

**Agent**:
One worker inside a session, with its own conversation, model, tokens and tool calls. Its type is `orchestrator`, `subagent` or `workflow`.
_Avoid_: worker, bot

**Orchestrator**:
The root agent of a session; it delegates work to subagents.
_Avoid_: main agent, parent agent

**Subagent**:
An agent started by another agent through the `Agent`, `Task` or `Workflow` tool; its `subagentType` names the agent definition it ran.
_Avoid_: child agent, sub-task

**Agent Hierarchy**:
The tree of agents in a session, from the orchestrator down through each delegation.
_Avoid_: agent tree, call graph

**Artifact**:
A file an agent wrote or edited during a session, extracted from its tool calls.
_Avoid_: output, deliverable

**Context Flow**:
How information moved between agents: what a parent passed down in a prompt and what a subagent returned.
_Avoid_: context graph, data flow

**Skill**:
A reusable Claude Code skill definition (`SKILL.md`), tracked across every session that invoked it.
_Avoid_: workflow, command, prompt

**Skill Execution**:
One invocation of a skill inside a session.
_Avoid_: skill run, usage

### Feedback and improvement

**Feedback Item**:
A note a person attaches to one agent in one session, with a category, saying what should change.
_Avoid_: comment, annotation, review note

**Execution Facts**:
Metrics computed by code from a session's records (cost, timing, errors, delegation), with no model involved.
_Avoid_: analytics, stats

**Execution Analysis**:
A Claude Code run that judges a session against its skill and agent definitions and says which agents need feedback.
_Avoid_: session analysis, AI review

**Skill Analysis**:
A Claude Code run that judges a skill across all of its executions, feedback and Context Documents.
_Avoid_: skill review, skill report

**Improvement**:
A Claude Code run that resumes a session and edits skill or agent definitions to address its feedback items.
_Avoid_: fix run, apply feedback

**Cycle**:
One numbered attempt of an execution analysis, skill analysis or improvement for the same target; later cycles build on earlier ones.
_Avoid_: iteration, round, attempt

**Edit Approval**:
The browser step where a person approves or denies each Edit or Write an improvement proposes, relayed through a PreToolUse hook.
_Avoid_: permission prompt, approval gate

**Context Document**:
A file (`.xlsx`, `.pptx`, `.md`, `.txt`) attached to a skill or a project that skill analysis measures against.
_Avoid_: attachment, reference doc

**Self-Healing**:
A skill's setting to analyse, and optionally fix, itself after a number of executions. Modes: analysis only, analysis and fix, fully automatic.
_Avoid_: auto-improve, autopilot

### Monitoring

**Threshold Alert**:
A record that an active session's cost or duration crossed a configured limit; it resolves itself when the session ends.
_Avoid_: warning, notification

**Threshold Monitor**:
The background loop in the server process that checks active sessions against thresholds every two minutes.
_Avoid_: watcher, cron

### Workspace

**Workspace**:
The multi-pane investigation view of one session, with its layout saved as a snapshot.
_Avoid_: dashboard, session page

**Pane**:
One resizable region of a workspace that holds tabs (agent detail, timeline, artifacts, analytics).
_Avoid_: panel, window

### Accounts

**User**:
A person signed in to AgentWatch. The app knows a user by `id`, `email` and `name` only; how they signed in (today email and password, later EG single sign-on) stays inside `src/lib/auth/` (ADR-0008). Email addresses are stored in lower case and are not verified.
_Avoid_: account, member, login

**Local User**:
The user last signed in on this machine, kept as `localUserId` in its local settings. Work the server does with no request behind it, such as the threshold monitor, runs as this user, and waits until someone has signed in.
_Avoid_: default user, machine user

**Ownership**:
Which user a record belongs to, in its `user_id` column (ADR-0009). Every query filters by it, and another user's record is not found. A session belongs to the user who indexed it first. (Not to be confused with a Registered Project's owner, a team role.)
_Avoid_: author, creator

**Claim**:
Giving the records written before sign-in existed, which belong to nobody, to the first user who signs in on a machine. Records still unowned after that are invisible to everyone.
_Avoid_: migrate, adopt

### Storage

**Local Settings**:
Settings that describe one machine rather than the user, such as the folders of its data sources and the local user. Kept in `data/local-settings.json` on that machine, never in the shared database.
_Avoid_: machine config, local preferences

**Migration**:
One numbered SQL file in `db/migrations/` that changes the database schema, applied once and in order, and never edited after it is merged. `0000_baseline` is the first one (see `docs/database.md`).
_Avoid_: schema version, upgrade script

## Flagged ambiguities

- The `conversations` table stores **sessions** (one row per root conversation); its name predates the Session term.
- `ImprovementCycle` is declared twice, in `src/types/feedback.ts` (session improvement) and `src/types/skills.ts` (skill-level history). They are different shapes for related concepts.
