import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { buildToolTimeline } from '@/features/session-analytics/server/tool-timeline';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; agentId: string }> },
) {
  try {
    const { id: sessionId, agentId } = await params;
    const result = buildToolTimeline(getDatabase(), sessionId, agentId);
    if (!result.found)
      return NextResponse.json({ error: result.error }, { status: 404 });
    return NextResponse.json(result.timeline);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
