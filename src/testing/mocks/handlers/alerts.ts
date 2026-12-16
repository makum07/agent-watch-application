import { http, HttpResponse } from 'msw';
import { db } from '../db';

// Mirrors src/app/api/v2/alerts and src/app/api/v2/preferences.

export const alertsHandlers = [
  http.get('*/api/v2/alerts', ({ request }) => {
    const limit = Number(new URL(request.url).searchParams.get('limit') ?? 50);
    const alerts = [...db.alerts]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
    return HttpResponse.json({
      alerts,
      total: db.alerts.length,
      activeCount: db.alerts.filter((a) => a.status === 'active').length,
    });
  }),

  http.patch('*/api/v2/alerts/:id', async ({ params, request }) => {
    const { status } = (await request.json()) as {
      status: 'dismissed' | 'resolved';
    };
    const target = db.alerts.find((a) => a.id === params.id);
    if (!target)
      return HttpResponse.json({ error: 'Alert not found' }, { status: 404 });
    const now = Date.now();
    db.alerts = db.alerts.map((a) =>
      a.sessionId === target.sessionId &&
      a.thresholdType === target.thresholdType &&
      a.status === 'active'
        ? { ...a, status, resolvedAt: now, updatedAt: now }
        : a,
    );
    return HttpResponse.json({
      alert: db.alerts.find((a) => a.id === params.id),
    });
  }),

  http.get('*/api/v2/preferences', () => HttpResponse.json(db.preferences)),

  http.put('*/api/v2/preferences/:key', async ({ params, request }) => {
    const { value } = (await request.json()) as { value: unknown };
    db.preferences = { ...db.preferences, [params.key as string]: value };
    return HttpResponse.json({ key: params.key, value });
  }),
];
