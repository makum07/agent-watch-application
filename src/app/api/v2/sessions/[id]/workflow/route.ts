import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { resolveSessionSource } from '@/lib/api/resolve-source';
import { listSessionWorkflows } from '@/features/session-analytics/server/workflows';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    const sourceId = await resolveSessionSource(req, id);
    return NextResponse.json({
      workflows: listSessionWorkflows(getDatabase(sourceId), id),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
