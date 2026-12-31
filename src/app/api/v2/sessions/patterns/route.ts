import { NextRequest, NextResponse } from 'next/server';
import {
  discoverSessions,
  ingestSession,
  visibleDiscoveredSessions,
} from '@/lib/services/session-ingester';
import { detectPatterns } from '@/lib/services/pattern-detector';
import type { Session } from '@/types/session';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(async (req: NextRequest, _context, user) => {
  try {
    const sourceId = req.nextUrl.searchParams.get('source') ?? undefined;
    const discovered = (
      await visibleDiscoveredSessions(user.id, discoverSessions(sourceId))
    ).slice(0, 15);

    const sessions: Session[] = [];
    for (const s of discovered) {
      const session = await ingestSession(user.id, s.id, sourceId);
      if (session) sessions.push(session);
    }

    const patterns = detectPatterns(sessions);

    return NextResponse.json({ patterns, sessionCount: sessions.length });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
});
