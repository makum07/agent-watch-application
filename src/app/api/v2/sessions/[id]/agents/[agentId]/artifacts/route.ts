import { NextRequest, NextResponse } from 'next/server';
import { listAgentArtifacts } from '@/features/agents/server/agent-artifacts';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; agentId: string }> },
) {
  const { agentId } = await params;
  try {
    return NextResponse.json({ artifacts: await listAgentArtifacts(agentId) });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
