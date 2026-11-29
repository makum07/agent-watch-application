// Broadcast plumbing shared by every feature that drives the `claude` CLI in
// stream-json mode: cycle events go out over the WebSocket as
// `{ type, ...correlation, ...payload }`. Parsing the events into log rows
// lives in src/lib/stream-entries.ts, which the browser uses too.

import { getWsServer } from '@/lib/websocket/ws-server';

/** The `{ type, ...correlation, ...payload }` broadcast shape shared by every cycle-based feature. */
export function createCycleBroadcaster(correlation: Record<string, unknown>) {
  const wss = getWsServer();
  return (type: string, payload: Record<string, unknown> = {}) => {
    wss?.broadcast({ type, ...correlation, ...payload } as never);
  };
}
