import { NextRequest, NextResponse } from 'next/server';
import {
  discoverSessions,
  visibleDiscoveredSessions,
} from '@/lib/services/session-ingester';
import { listSessionHistory } from '@/features/sessions/server/session-history';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(async (req: NextRequest, _context, user) => {
  try {
    const sourceId = req.nextUrl.searchParams.get('source') ?? undefined;
    const discovered = await visibleDiscoveredSessions(
      user.id,
      discoverSessions(sourceId),
    );
    const history = await listSessionHistory(user.id, { limit: 200 }, sourceId);

    const historyMap = new Map(history.map((h) => [h.sessionId, h]));

    const sessions = discovered.map((s) => ({
      id: s.id,
      filePath: s.filePath,
      projectPath: s.projectPath,
      projectDisplayName: s.projectDisplayName,
      created: s.created,
      lastModified: s.lastModified,
      history: historyMap.get(s.id) || null,
    }));

    return NextResponse.json({ sessions, total: sessions.length });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
});
