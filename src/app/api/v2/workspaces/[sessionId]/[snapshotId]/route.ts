import { NextRequest, NextResponse } from 'next/server';
import { deleteSnapshot } from '@/features/workspace/server/workspace-snapshots';
import { withUser } from '@/lib/auth/current-user';

export const DELETE = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ sessionId: string; snapshotId: string }> },
    user,
  ) => {
    const { sessionId, snapshotId } = await params;
    const deleted = await deleteSnapshot(user.id, sessionId, snapshotId);
    if (!deleted)
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  },
);
