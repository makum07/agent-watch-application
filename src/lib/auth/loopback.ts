import type { IncomingMessage } from 'node:http';

// Claude Code's PreToolUse hook calls /api/v2/hooks/permission with no
// session cookie, so that route accepts callers on this machine instead
// (ADR-0008). Route handlers cannot see the caller's address, so server.ts
// writes it into a header on every request, replacing any value the caller
// sent.

export const CLIENT_ADDRESS_HEADER = 'x-agentwatch-client-address';

/** Whether `address` is this machine (127.0.0.0/8 or ::1, also IPv4-mapped). */
export function isLoopbackAddress(address: string | null | undefined): boolean {
  if (!address) return false;
  const ip = address.replace(/^::ffff:/i, '');
  return ip === '::1' || /^127(\.\d{1,3}){3}$/.test(ip);
}

/** Called by server.ts for each request, before Next.js sees it. */
export function stampClientAddress(req: IncomingMessage): void {
  req.headers[CLIENT_ADDRESS_HEADER] = req.socket.remoteAddress ?? '';
}

/**
 * Whether the request came from this machine. False when server.ts did not
 * stamp the address (for example under plain `next dev`), so the check fails
 * closed.
 */
export function isLoopbackRequest(req: Request): boolean {
  return isLoopbackAddress(req.headers.get(CLIENT_ADDRESS_HEADER));
}
