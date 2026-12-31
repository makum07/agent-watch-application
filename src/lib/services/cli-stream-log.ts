// Broadcast plumbing shared by every feature that drives the `claude` CLI in
// stream-json mode: cycle events go out over the WebSocket as
// `{ type, ...correlation, ...payload }`. Parsing the events into log rows
// lives in src/lib/stream-entries.ts, which the browser uses too.

import { getWsServer } from '@/lib/websocket/ws-server';

/**
 * The `{ type, ...correlation, ...payload }` event shape shared by every
 * cycle-based feature, sent only to the connections of the user who started
 * the cycle (ADR-0009).
 */
export function createCycleBroadcaster(
  userId: string,
  correlation: Record<string, unknown>,
) {
  const wss = getWsServer();
  return (type: string, payload: Record<string, unknown> = {}) => {
    wss?.sendToUser(userId, { type, ...correlation, ...payload } as never);
  };
}
