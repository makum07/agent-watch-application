import { http, HttpResponse } from 'msw';
import type { FeedbackItem, ImprovementCycle } from '@/types/feedback';
import { db } from '../db';

// Mirrors src/app/api/v2/sessions/[id]/feedback and .../improvements.

export const feedbackHandlers = [
  http.get('*/api/v2/sessions/:sessionId/feedback', ({ params }) =>
    HttpResponse.json({
      items: db.feedbackItems.filter((i) => i.sessionId === params.sessionId),
    }),
  ),

  http.post(
    '*/api/v2/sessions/:sessionId/feedback',
    async ({ params, request }) => {
      const body = (await request.json()) as Omit<
        FeedbackItem,
        'id' | 'sessionId' | 'createdAt'
      >;
      const item: FeedbackItem = {
        id: `fb-${db.feedbackItems.length + 1}`,
        sessionId: params.sessionId as string,
        agentId: body.agentId,
        agentName: body.agentName ?? null,
        category: body.category,
        text: body.text.trim(),
        messageId: body.messageId ?? null,
        artifactId: body.artifactId ?? null,
        createdAt: new Date().toISOString(),
      };
      db.feedbackItems = [...db.feedbackItems, item];
      return HttpResponse.json(item, { status: 201 });
    },
  ),

  http.patch('*/api/v2/sessions/:sessionId/feedback', async ({ request }) => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    const updates = (await request.json()) as Partial<FeedbackItem>;
    const index = db.feedbackItems.findIndex((i) => i.id === itemId);
    if (index < 0)
      return HttpResponse.json({ error: 'Not found' }, { status: 404 });
    db.feedbackItems[index] = { ...db.feedbackItems[index], ...updates };
    return HttpResponse.json(db.feedbackItems[index]);
  }),

  http.delete('*/api/v2/sessions/:sessionId/feedback', ({ request }) => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    db.feedbackItems = db.feedbackItems.filter((i) => i.id !== itemId);
    return HttpResponse.json({ ok: true });
  }),

  http.get('*/api/v2/sessions/:sessionId/improvements/preview', () =>
    HttpResponse.json({ prompt: '# Improve the agents from this feedback' }),
  ),

  http.get('*/api/v2/sessions/:sessionId/improvements', ({ params }) =>
    HttpResponse.json({
      cycles: db.improvementCycles.filter(
        (c) => c.sessionId === params.sessionId,
      ),
    }),
  ),

  http.post(
    '*/api/v2/sessions/:sessionId/improvements',
    async ({ params, request }) => {
      const body = (await request.json()) as {
        model: string;
        customPrompt?: string;
        skipPermissions?: boolean;
      };
      db.improvementRequests.push(body);
      const sessionId = params.sessionId as string;
      const cycle: ImprovementCycle = {
        id: `imp-${db.improvementCycles.length + 1}`,
        sessionId,
        cycleNumber:
          db.improvementCycles.filter((c) => c.sessionId === sessionId).length +
          1,
        feedbackIds: db.feedbackItems.map((i) => i.id),
        generatedPrompt: body.customPrompt ?? '',
        claudeResponse: null,
        status: 'applying',
        createdAt: new Date().toISOString(),
        completedAt: null,
        snapshotSize: null,
        fileChanges: null,
        streamEntries: null,
        permissionMode: body.skipPermissions ? 'skip' : 'approve',
      };
      db.improvementCycles = [cycle, ...db.improvementCycles];
      return HttpResponse.json(cycle, { status: 201 });
    },
  ),
];
