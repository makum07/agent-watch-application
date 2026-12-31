import { NextRequest, NextResponse } from 'next/server';
import { listAlerts } from '@/features/alerts/server/alert-store';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(async (req: NextRequest, _context, user) => {
  const url = new URL(req.url);
  return NextResponse.json(
    await listAlerts(user.id, {
      status: url.searchParams.get('status'),
      limit: parseInt(url.searchParams.get('limit') || '50', 10),
      offset: parseInt(url.searchParams.get('offset') || '0', 10),
    }),
  );
});
