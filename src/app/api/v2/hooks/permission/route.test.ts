import { describe, expect, it } from 'vitest';
import { CLIENT_ADDRESS_HEADER } from '@/lib/auth/loopback';
import { requestWithCookie } from '@/testing/auth';
import { POST } from './route';

// The edit-approval hook route has no sign-in, so it must only answer
// Claude Code running on this machine (ADR-0008).

function hookCall(address?: string) {
  return requestWithCookie('/api/v2/hooks/permission', undefined, {
    method: 'POST',
    headers: address ? { [CLIENT_ADDRESS_HEADER]: address } : {},
    body: JSON.stringify({
      tool_name: 'Edit',
      tool_input: {},
      session_id: 'no-such-session',
    }),
  });
}

describe('POST /api/v2/hooks/permission', () => {
  it.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])(
    'answers a caller at %s',
    async (address) => {
      const response = await POST(hookCall(address));
      expect(response.status).toBe(200);
      // No improvement is running, so the hook is told to deny the edit.
      expect(await response.json()).toMatchObject({
        hookSpecificOutput: { permissionDecision: 'deny' },
      });
    },
  );

  it.each(['10.0.0.5', '192.168.1.20', '::ffff:10.0.0.5', '2001:db8::1'])(
    'refuses a caller at %s',
    async (address) => {
      const response = await POST(hookCall(address));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: 'Only callers on this machine may use this route',
      });
    },
  );

  it('refuses a request whose address server.ts did not record', async () => {
    expect((await POST(hookCall())).status).toBe(403);
  });
});
