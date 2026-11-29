import { http, HttpResponse } from 'msw';
import type { ExecutionAnalysisCycle } from '@/types/analytics';
import { db } from '../db';

// Mirrors src/app/api/v2/sessions/[id]/analysis and [cycleId]/route.ts.

export const executionAnalysisHandlers = [
  http.get('*/api/v2/sessions/:sessionId/analysis', ({ params, request }) => {
    if (new URL(request.url).searchParams.get('preview') === '1') {
      return HttpResponse.json({
        prompt: `# Analyse session ${params.sessionId}`,
      });
    }
    const cycles = db.analysisCycles.filter(
      (c) => c.sessionId === params.sessionId,
    );
    return HttpResponse.json({ cycles });
  }),

  http.post(
    '*/api/v2/sessions/:sessionId/analysis',
    async ({ params, request }) => {
      const body = (await request.json()) as {
        model: string;
        customPrompt?: string;
      };
      const sessionId = params.sessionId as string;
      const cycle: ExecutionAnalysisCycle = {
        id: `cycle-${db.analysisCycles.length + 1}`,
        sessionId,
        cycleNumber:
          db.analysisCycles.filter((c) => c.sessionId === sessionId).length + 1,
        analysisPrompt: body.customPrompt ?? `# Analyse session ${sessionId}`,
        analysisResponse: null,
        executionFindings: null,
        outcomeFindings: null,
        enhancementOpportunities: null,
        status: 'analyzing',
        streamEntries: null,
        model: null,
        cliSessionId: null,
        createdAt: new Date().toISOString(),
        completedAt: null,
      };
      db.analysisCycles = [cycle, ...db.analysisCycles];
      db.analysisRequests.push(body);
      return HttpResponse.json(cycle, { status: 201 });
    },
  ),

  http.patch('*/api/v2/sessions/:sessionId/analysis/:cycleId', ({ params }) => {
    const cycle = db.analysisCycles.find((c) => c.id === params.cycleId);
    if (!cycle)
      return HttpResponse.json({ error: 'Cycle not found' }, { status: 404 });
    if (cycle.status !== 'analyzing')
      return HttpResponse.json(
        { error: 'Cycle is not running' },
        { status: 400 },
      );
    return HttpResponse.json({ ok: true, status: 'cancelling' });
  }),

  http.delete('*/api/v2/sessions/:sessionId/analysis', ({ request }) => {
    const cycleId = new URL(request.url).searchParams.get('cycleId');
    const before = db.analysisCycles.length;
    db.analysisCycles = db.analysisCycles.filter((c) => c.id !== cycleId);
    return db.analysisCycles.length < before
      ? HttpResponse.json({ ok: true })
      : HttpResponse.json({ error: 'Cycle not found' }, { status: 404 });
  }),
];
