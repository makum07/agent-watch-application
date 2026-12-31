import { NextRequest, NextResponse } from 'next/server';
import { buildContextGraph } from '@/features/agents/server/context-graph';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await params;

    try {
      return NextResponse.json({
        graph: await buildContextGraph(id),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
