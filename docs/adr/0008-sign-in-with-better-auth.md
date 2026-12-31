# Sign-in with Better Auth

AgentWatch is moving from one person's local tool to a shared app: one Postgres database for every laptop and, later, a hosted central app (ADR-0007). Rows will have to say whose they are, so people must sign in. This settles decision D-08 on the roadmap.

We use [Better Auth](https://www.better-auth.com) with its Drizzle adapter on our Postgres, and **email and password** for now. Sessions are stored in the database and carried by an HTTP-only cookie (`agentwatch.session_token`). Better Auth's tables (`user`, `session`, `account`, `verification`) are in `src/lib/db/schema/auth.ts` and are created by the `0001_auth` migration like any other table.

We chose Better Auth over writing our own sign-in, and over Auth.js and hosted services, because it runs inside our own Next.js server and database (nothing leaves the network), works with Drizzle and Postgres directly, and has a single sign-on plugin (OIDC and SAML) for the company identity provider later.

## The rest of the app knows only a user id

`src/lib/auth/` is the only code that imports Better Auth. Everything else depends on the signed-in user's `{ id, email, name }` (`User` in `src/types/user.ts`):

- `getCurrentUser()` for server components, and `requireUser(req)` and `withUser(handler)` for route handlers. A handler wrapped in `withUser` receives the user, or the caller gets 401 `{ error: 'Sign in required' }`.
- `src/lib/auth/auth-client.ts` is the browser side, used by the sign-in and sign-up forms in `src/features/auth/`.
- Tables that belong to a user will reference `user.id`, and nothing else about how the user signed in.

So EG single sign-on (Better Auth's SSO plugin with Keycloak or Entra ID, decision D-29) can replace email and password by changing `src/lib/auth/` and the two forms, without touching features or data.

## What needs sign-in

Every page and every API route, except:

| Route | Why it is open | What protects it instead |
|---|---|---|
| `/sign-in`, `/sign-up` | Someone signed out has to reach them. | Nothing to protect. |
| `/api/auth/*` | Better Auth's own routes (sign-up, sign-in, sign-out, session). | Better Auth: password hashing, an origin check against `BETTER_AUTH_URL`, and the domain allowlist. |
| `/api/health` | The end-to-end tests and deploy checks poll it. | It returns no data. |
| `/api/v2/hooks/permission` | Claude Code's PreToolUse hook (ADR-0005) calls it with no cookie. | Loopback callers only: `server.ts` records each request's socket address in a header, replacing anything the caller sent, and the route refuses (403) any address that is not this machine. |

- **Pages**: the request interception in `src/proxy.ts` (Next.js 16 renamed middleware to proxy) checks the session against the database and sends a visitor without one to `/sign-in?next=<path>`. After signing in they go back to `next`, which must be a path inside the app.
- **API routes**: every `/api/v2` route handler is wrapped in `withUser`. `src/app/api/v2/routes-require-sign-in.test.ts` walks the route files and fails on one that is not, apart from the hook route above.
- **WebSocket**: `server.ts` checks the session cookie on the `/ws` upgrade and refuses it with 401 without a valid session.

## This machine's user

The server also works when no request is being served, for example the threshold monitor. That work needs a user to act for. At every sign-in the user's id is saved in this machine's local settings (`data/local-settings.json`, key `localUserId`); background work runs as that user, and skips its work while nobody has signed in on the machine.

## Settings

- `BETTER_AUTH_SECRET` signs the cookies. The server refuses to start without it.
- `BETTER_AUTH_URL` is the address people open AgentWatch at; it defaults to `http://localhost:<PORT>`. Sign-in requests from another origin are refused.
- `AGENTWATCH_ALLOWED_EMAIL_DOMAINS`, when set, refuses sign-up for addresses at other domains.

## Consequences

- **Known risk for the proof of concept: email addresses are not verified.** There is no mail server, so anyone who can reach the sign-up page could sign up with a colleague's address and, once teams exist, be treated as that colleague on a registered project. The domain allowlist narrows this to people with an address at an allowed domain; EG single sign-on removes it. Until then, AgentWatch must only be reachable on a trusted network.
- The hook route's loopback check trusts the socket address. Behind a reverse proxy on the same machine every caller would look local, so a hosted deployment must not expose `/api/v2/hooks/permission`; edit approval only makes sense on the local app anyway.
- Pages check the session against the database on every request, not just whether a cookie exists, because server-rendered pages read data straight away. This costs one small query per page load.
- End-to-end tests sign up a fresh user first (a Playwright setup project saves the cookie), and server tests sign up through Better Auth's server API (`src/testing/auth.ts`).
- Password reset is not available until there is a way to send email or single sign-on replaces passwords.
