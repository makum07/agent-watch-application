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
7. `execution-analysis`: the analysis panel, its store and the execution analyzer.
8. `feedback`: feedback panel and store, improvements, edit approval. The agent view's feedback tab moves here too, and `AgentView` takes it as a prop.
9. `skills`: skills dashboard, skill registry, skill analysis, self-healing, context documents.
10. `workspace`: shell, panes, snapshots; last, because it composes the others.

After the moves, split the files that exceed the size limit in `CODING_STANDARDS.md`, starting with `execution-analyzer.ts`, `feedback-panel.tsx` and `analysis-history.tsx`.

## Not adopted yet

The structure and import rules follow bulletproof-react. These parts of it do not yet, and each would change behaviour, so each needs its own change:

- **Server state through React Query.** Components fetch in `useEffect` and zustand stores hold server data; bulletproof keeps server data in React Query, with a `getX` function and `useX` hook per endpoint over one API client.
- **Integration tests with Testing Library and MSW, and end-to-end tests with Playwright.** Tests today cover server logic and `api/` functions only.
- **A validated `src/config/env.ts`.** Settings are read from `process.env` where they are used.
- **Prettier, pre-commit hooks, and a lint rule for kebab-case file names.**
