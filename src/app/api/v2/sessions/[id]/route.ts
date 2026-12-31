import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ingestSession, forceReindex } from '@/lib/services/session-ingester';
import { recordSessionOpen } from '@/features/sessions/server/session-history';
import { getSources } from '@/lib/sources';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id } = await params;
      // Prefer explicit ?source= param, then cookie, then search all sources
      const paramSource = req.nextUrl.searchParams.get('source') ?? undefined;
      const cookieStore = await cookies();
      const cookieSource = cookieStore.get('aw-source')?.value ?? undefined;

      let sourceId = paramSource ?? cookieSource;
      let session = await ingestSession(user.id, id, sourceId);

      // If not found under resolved source, try all other sources
      if (!session) {
        const allSources = getSources();
        for (const src of allSources) {
          if (src.id === sourceId) continue;
          const s = await ingestSession(user.id, id, src.id);
          if (s) {
            session = s;
            sourceId = src.id;
            break;
          }
        }
      }

      if (!session) {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }

      await recordSessionOpen(user.id, session, sourceId);

      return NextResponse.json(session);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const DELETE = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id } = await params;
      const sourceId = req.nextUrl.searchParams.get('source') ?? undefined;
      const session = await forceReindex(user.id, id, sourceId);

      if (!session) {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }

      return NextResponse.json({
        reindexed: true,
        agentCount: session.agents.length,
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
