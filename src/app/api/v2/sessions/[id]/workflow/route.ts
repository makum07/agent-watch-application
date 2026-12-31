import { NextRequest, NextResponse } from 'next/server';
import { listSessionWorkflows } from '@/features/session-analytics/server/workflows';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await params;

    try {
      return NextResponse.json({
        workflows: await listSessionWorkflows(id),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
