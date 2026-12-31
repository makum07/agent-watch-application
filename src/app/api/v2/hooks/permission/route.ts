import { NextRequest, NextResponse } from 'next/server';
import { getWsServer } from '@/lib/websocket/ws-server';
import { randomUUID } from 'crypto';
import { getActiveCycle, waitForApproval } from '@/lib/hooks/permission-state';
import { isLoopbackRequest } from '@/lib/auth/loopback';

// Claude Code's PreToolUse hook calls this with no session cookie, so it is
// the one /api/v2 route without sign-in. It answers callers on this machine
// only (ADR-0008).
export async function POST(req: NextRequest) {
  if (!isLoopbackRequest(req)) {
    return NextResponse.json(
      { error: 'Only callers on this machine may use this route' },
      { status: 403 },
    );
  }
  const input = await req.json();
  const { tool_name, tool_input, session_id } = input;

  const active = getActiveCycle(session_id);
  if (!active) {
    return NextResponse.json({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          'No active improvement cycle for this session',
      },
    });
  }

  const wss = getWsServer();
  if (!wss) {
    return NextResponse.json({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'WebSocket server unavailable',
      },
    });
  }

  // Only the user who started the cycle is asked, and only their answer
  // counts (the runner checks who sent it).
  const { cycleId, userId } = active;
  const requestId = randomUUID();

  wss.sendToUser(userId, {
    type: 'improvement_permission_request',
    sessionId: session_id,
    cycleId,
    requestId,
    toolName: tool_name,
    toolInput: tool_input,
  } as never);

  const { approved, expired } = await waitForApproval(requestId);

  wss.sendToUser(userId, {
    type: 'improvement_permission_resolved',
    sessionId: session_id,
    cycleId,
    requestId,
    approved,
    expired,
  } as never);

  return NextResponse.json({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: approved ? 'allow' : 'deny',
      permissionDecisionReason: approved
        ? 'User approved via AgentWatch'
        : expired
          ? 'No response via AgentWatch before the approval request expired'
          : 'User denied via AgentWatch',
    },
  });
}
