import { NextRequest, NextResponse } from 'next/server';
import { listSessionWorkflows } from '@/features/session-analytics/server/workflows';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    return NextResponse.json({
      workflows: await listSessionWorkflows(id),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
