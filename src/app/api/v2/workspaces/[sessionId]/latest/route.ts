import { NextRequest, NextResponse } from 'next/server';
import { getAutoSave } from '@/features/workspace/server/workspace-snapshots';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> },
    user,
  ) => {
    const { sessionId } = await params;
    const snapshot = await getAutoSave(user.id, sessionId);
    if (!snapshot)
      return NextResponse.json({ error: 'No snapshot found' }, { status: 404 });
    return NextResponse.json(snapshot);
  },
);
