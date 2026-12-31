import { NextRequest, NextResponse } from 'next/server';
import {
  listNamedSnapshots,
  saveSnapshot,
} from '@/features/workspace/server/workspace-snapshots';
import type { WorkspaceSnapshot } from '@/types/workspace';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> },
    user,
  ) => {
    const { sessionId } = await params;
    const snapshots = await listNamedSnapshots(user.id, sessionId);
    return NextResponse.json({ snapshots });
  },
);

export const POST = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> },
    user,
  ) => {
    try {
      const { sessionId } = await params;
      const snapshot: WorkspaceSnapshot = await req.json();
      snapshot.sessionId = sessionId;
      const saved = await saveSnapshot(user.id, snapshot);
      if (!saved)
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      return NextResponse.json(saved);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
