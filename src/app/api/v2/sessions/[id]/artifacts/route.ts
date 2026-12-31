import { NextRequest, NextResponse } from 'next/server';
import { listSessionArtifacts } from '@/features/session-analytics/server/session-artifacts';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: sessionId } = await params;
  try {
    return NextResponse.json({
      artifacts: await listSessionArtifacts(sessionId),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
