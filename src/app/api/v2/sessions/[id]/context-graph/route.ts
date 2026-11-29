import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { resolveSessionSource } from '@/lib/api/resolve-source';
import { buildContextGraph } from '@/features/agents/server/context-graph';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    const sourceId = await resolveSessionSource(req, id);
    return NextResponse.json({
      graph: buildContextGraph(getDatabase(sourceId), id),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
