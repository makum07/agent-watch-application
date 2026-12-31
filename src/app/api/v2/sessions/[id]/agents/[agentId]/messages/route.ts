import { NextRequest, NextResponse } from 'next/server';
import { getAgentMessages } from '@/lib/services/session-ingester';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string; agentId: string }> },
    user,
  ) => {
    try {
      const { id, agentId } = await params;
      const url = new URL(req.url);
      const page = parseInt(url.searchParams.get('page') || '0', 10);
      const limit = parseInt(url.searchParams.get('limit') || '50', 10);

      const result = await getAgentMessages(
        user.id,
        id,
        agentId,
        page,
        Math.min(limit, 100),
      );

      if (!result) {
        return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
      }

      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
