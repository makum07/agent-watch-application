import { NextRequest, NextResponse } from 'next/server';
import { searchSessionMessages } from '@/features/session-analytics/server/session-search';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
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
      return NextResponse.json(
        await searchSessionMessages(user.id, id, {
          q,
          agentTypes,
          roles,
          page,
          limit,
        }),
      );
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
