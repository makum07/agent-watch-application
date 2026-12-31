import { NextRequest, NextResponse } from 'next/server';
import { listAlerts } from '@/features/alerts/server/alert-store';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  return NextResponse.json(
    await listAlerts({
      status: url.searchParams.get('status'),
      limit: parseInt(url.searchParams.get('limit') || '50', 10),
      offset: parseInt(url.searchParams.get('offset') || '0', 10),
    }),
  );
}
