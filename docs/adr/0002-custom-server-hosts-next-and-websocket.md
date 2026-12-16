# A custom Node server hosts Next.js and the WebSocket

`server.ts` starts Next.js inside a plain Node HTTP server, serves a WebSocket on `/ws` from the same port, and starts long-lived background services (the threshold monitor, pricing sync). Live session updates, streamed Claude Code output and edit approvals all need a socket and in-process state that outlive a single request, which Next.js route handlers alone cannot provide.

## Consequences

- Run the app with `npm run dev:server` (or `npm run aw`). `npm run dev` starts Next.js alone, without the WebSocket or background services.
- The app cannot be deployed to a serverless host; it is a single long-running local process.
- Route handlers reach the socket through `globalThis.__wss`, set in `server.ts`.
