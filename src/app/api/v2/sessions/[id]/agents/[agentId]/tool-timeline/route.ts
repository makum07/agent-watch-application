import { NextRequest, NextResponse } from 'next/server';
import { buildToolTimeline } from '@/features/session-analytics/server/tool-timeline';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string; agentId: string }> },
    user,
  ) => {
    try {
      const { id: sessionId, agentId } = await params;
      const result = await buildToolTimeline(user.id, sessionId, agentId);
      if (!result.found)
        return NextResponse.json({ error: result.error }, { status: 404 });
      return NextResponse.json(result.timeline);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
