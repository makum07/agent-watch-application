import { NextRequest, NextResponse } from 'next/server';
import { listSessionArtifacts } from '@/features/session-analytics/server/session-artifacts';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    const { id: sessionId } = await params;
    try {
      return NextResponse.json({
        artifacts: await listSessionArtifacts(user.id, sessionId),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
