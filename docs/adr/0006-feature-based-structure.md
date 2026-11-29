# Organise code by feature (bulletproof-react)

Code is grouped by technical kind today (`components/`, `store/`, `hooks/`, `lib/services/`), so one feature such as feedback is spread over five folders, and nothing stops features depending on each other. We are moving to the [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) layout: everything under `src/`, one folder per feature in `src/features/`, and dependencies that point one way (shared → features → app), enforced by ESLint. We chose it over a layer-based layout because most changes here are made one feature at a time, and it is the convention most React developers already know.

## Consequences

- Server code a feature owns (its services and route logic) moves into `src/features/<feature>/server/`. Infrastructure several features use (`lib/db`, `lib/parser`, the session ingester, the Claude Code CLI runner, pricing, the WebSocket server) stays shared in `src/lib/`.
- The workspace's panes show several features side by side, so the workspace composes them in its route instead of importing them.

## Migration

One pull request per step, with the app running after each. Each feature step moves the feature's files, splits them into its `api/`, `server/`, `components/` and `types/` folders without changing behaviour, and adds an ESLint zone for it.

1. ~~Move `app/`, `components/`, `hooks/`, `lib/`, `store/` and `types/` under `src/`, and point the `@/*` path at `./src/*`.~~ Done.
2. ~~`sources`: data source switcher and settings (small; proves the pattern).~~ Done; the reference example.
3. ~~`alerts`: threshold alerts page, threshold monitor.~~ Done; `server.ts` now starts the monitor, since shared `lib/` may not import a feature.
4. ~~`sessions`: home page session list, search, pins, session history.~~ Done; the home and skills page views moved next to their routes, and the navbar takes the search as a slot.
5. ~~`agents`: agent detail and its tabs.~~ Done; `InlineMarkdown` moved to shared components because session artifacts use it too.
6. ~~`session-analytics`: hierarchy, timeline, context flow, analytics, cost, cross-agent search, export.~~ Done; the search, workflow, tool-timeline and export route logic moved into its `server/`, and the context graph into `agents/server/` (its only caller). `AnalyticsDashboard` takes the execution analysis panel as a prop.
7. ~~`execution-analysis`: the analysis panel, its store and the execution analyzer.~~ Done; the cycles are a React Query query, and a slim store keeps only the live run (stream, model, error). Parsing the CLI's stream events is shared in `src/lib/stream-entries.ts` for the remaining CLI-driven features.
8. ~~`feedback`: feedback panel and store, improvements, edit approval.~~ Done; the workspace passes the agent view its Feedback tab and count, and passes the analysis panel an `onAddFeedback` callback, so neither imports the feedback feature. Edit-approval state (`src/lib/hooks/permission-state.ts`) stays shared, because skill self-healing uses it too.
9. ~~`skills`: skills dashboard, skill registry, skill analysis, self-healing, context documents.~~ Done; the session ingester still records which skills a session ran, through `src/lib/services/skill-executions.ts`, so shared `lib/` never imports the feature (this also removed the registry's `require()` workaround for the old import cycle). Skill and project document uploads share one server helper. Pages read the active source through `src/hooks/use-active-source-id.ts` and pass it into every query key.
10. ~~`workspace`: shell, panes, snapshots; last, because it composes the others.~~ Done; the workspace feature owns the layout machinery (shell, panes, layout menu, saved layouts, session loading), and the route composes the other features into it: `renderTab` maps each tab type to a feature view, and the sidebar, pin toggle and feedback review panel come in as props. The layout store stays shared in `src/store/`, because the agent and analytics views open tabs and close panes through it.

After the moves, split the files that exceed the size limit in `CODING_STANDARDS.md`, starting with `execution-analyzer.ts`, `feedback-panel.tsx` and `analysis-history.tsx`.

## Beyond the folder structure

The rest of bulletproof-react's conventions are adopted too, as described in `CODING_STANDARDS.md`: one API client and React Query hooks per endpoint, react-hook-form with zod, a validated `src/config/env.ts`, Testing Library + MSW and Playwright tests, Prettier, kebab-case names and a pre-commit hook. Every feature now follows these patterns.

Two bulletproof tools are deliberately left out: Storybook and the plop code generators. Neither changes how the app is built or behaves, so they can be added later if the team wants them.
