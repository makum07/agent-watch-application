import { http, HttpResponse } from 'msw';
import { db } from '../db';

// Mirrors the session-analytics routes: in-session search and analytics.

export const sessionAnalyticsHandlers = [
  http.get('*/api/v2/sessions/:sessionId/search', ({ request }) => {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const roles = url.searchParams.getAll('roles');
    const results = db.searchResults.filter(
      (r) =>
        r.snippet.toLowerCase().includes(q) &&
        (roles.length === 0 || roles.includes(r.role)),
    );
    return HttpResponse.json({
      results,
      total: results.length,
      hasMore: false,
    });
  }),

  http.get('*/api/v2/sessions/:sessionId/analytics', () => {
    return HttpResponse.json({ error: 'Session not found' }, { status: 404 });
  }),
];
