import { NextRequest, NextResponse } from 'next/server';
import { listAgentArtifacts } from '@/features/agents/server/agent-artifacts';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string; agentId: string }> },
    user,
  ) => {
    const { agentId } = await params;
    try {
      return NextResponse.json({
        artifacts: await listAgentArtifacts(user.id, agentId),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
