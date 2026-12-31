import { NextRequest, NextResponse } from 'next/server';
import {
  discoverSessions,
  ingestSession,
} from '@/lib/services/session-ingester';
import { detectPatterns } from '@/lib/services/pattern-detector';
import type { Session } from '@/types/session';

export async function GET(req: NextRequest) {
  try {
    const sourceId = req.nextUrl.searchParams.get('source') ?? undefined;
    const discovered = discoverSessions(sourceId).slice(0, 15);

    const sessions: Session[] = [];
    for (const s of discovered) {
      const session = await ingestSession(s.id, sourceId);
      if (session) sessions.push(session);
    }

    const patterns = detectPatterns(sessions);

    return NextResponse.json({ patterns, sessionCount: sessions.length });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
