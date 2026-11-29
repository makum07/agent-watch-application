import { http, HttpResponse } from 'msw';
import { db } from '../db';

// Mirrors src/app/api/v2/history and [sessionId]/route.ts.

export const historyHandlers = [
  http.get('*/api/v2/history', ({ request }) => {
    const q = new URL(request.url).searchParams.get('q')?.toLowerCase() ?? '';
    const sessions = db.history
      .filter((h) => h.title.toLowerCase().includes(q))
      .map((h) => ({
        sessionId: h.sessionId,
        title: h.title,
        project: h.project,
        lastOpened: h.lastOpened,
        snippet: null,
        matchType: 'title',
      }));
    return HttpResponse.json({ sessions, total: sessions.length });
  }),

  http.get('*/api/v2/history/:sessionId', ({ params }) => {
    const row = db.history.find((h) => h.sessionId === params.sessionId);
    return row
      ? HttpResponse.json(row)
      : HttpResponse.json({ error: 'Not found' }, { status: 404 });
  }),

  http.put('*/api/v2/history/:sessionId', async ({ params, request }) => {
    const update = (await request.json()) as Record<string, unknown>;
    const index = db.history.findIndex((h) => h.sessionId === params.sessionId);
    if (index < 0)
      return HttpResponse.json({ error: 'Not found' }, { status: 404 });
    db.history[index] = { ...db.history[index], ...update };
    return HttpResponse.json(db.history[index]);
  }),
];
