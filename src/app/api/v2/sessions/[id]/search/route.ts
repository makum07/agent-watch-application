import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { resolveSessionSource } from '@/lib/api/resolve-source';
import { searchSessionMessages } from '@/features/session-analytics/server/session-search';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(req.url);
  const q = url.searchParams.get('q')?.trim() ?? '';
  const agentTypes = url.searchParams.getAll('agentTypes');
  const roles = url.searchParams.getAll('roles');
  const page = Math.max(0, parseInt(url.searchParams.get('page') ?? '0', 10));
  const limit = Math.min(
    100,
    Math.max(1, parseInt(url.searchParams.get('limit') ?? '50', 10)),
  );

  if (!q) return NextResponse.json({ results: [], total: 0, hasMore: false });

  try {
    const sourceId = await resolveSessionSource(req, id);
    const db = getDatabase(sourceId);

    return NextResponse.json(
      searchSessionMessages(db, id, { q, agentTypes, roles, page, limit }),
    );
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
