import { NextRequest, NextResponse } from 'next/server';
import {
  getSessionHistory,
  updateSessionHistory,
} from '@/features/sessions/server/session-history';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> },
    user,
  ) => {
    const { sessionId } = await params;
    const history = await getSessionHistory(user.id, sessionId);
    if (!history)
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(history);
  },
);

export const PUT = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> },
    user,
  ) => {
    try {
      const { sessionId } = await params;
      const body = await req.json();
      const updated = await updateSessionHistory(user.id, sessionId, body);
      if (!updated)
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json(updated);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
