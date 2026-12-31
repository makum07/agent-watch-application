import { NextRequest, NextResponse } from 'next/server';
import { deleteSnapshot } from '@/features/workspace/server/workspace-snapshots';

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ sessionId: string; snapshotId: string }> },
) {
  const { sessionId, snapshotId } = await params;
  const deleted = await deleteSnapshot(sessionId, snapshotId);
  if (!deleted)
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
