import { NextRequest, NextResponse } from 'next/server';
import { getWsServer } from '@/lib/websocket/ws-server';
import { setAlertStatus } from '@/features/alerts/server/alert-store';
import { withUser } from '@/lib/auth/current-user';

export const PATCH = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    const { id } = await params;
    const body = await req.json();
    const { status } = body;

    if (!status || !['dismissed', 'resolved'].includes(status)) {
      return NextResponse.json(
        { error: 'Invalid status. Must be "dismissed" or "resolved".' },
        { status: 400 },
      );
    }

    const alert = await setAlertStatus(user.id, id, status);
    if (!alert) {
      return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
    }

    const wss = getWsServer();
    wss?.sendToUser(user.id, { type: 'threshold_alert_updated', alert });

    return NextResponse.json({ alert });
  },
);
