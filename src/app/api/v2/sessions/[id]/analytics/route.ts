import { NextRequest, NextResponse } from 'next/server';
import { ingestSession } from '@/lib/services/session-ingester';
import { computeExecutionFacts } from '@/lib/services/execution-facts';
import { resolveSessionSource } from '@/lib/api/resolve-source';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id } = await params;
      const sourceId = await resolveSessionSource(req, user.id, id);
      const session = await ingestSession(user.id, id, sourceId);

      if (!session) {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }

      const facts = await computeExecutionFacts(user.id, session);
      return NextResponse.json(facts);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
