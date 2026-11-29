import { http, HttpResponse } from 'msw';
import type { SkillAnalysisCycle } from '@/types/skills';
import { db } from '../db';

// Mirrors src/app/api/v2/skills/** and src/app/api/v2/projects/attachments/**.

function findSkill(skillId: string) {
  return db.skills.find((s) => s.id === skillId);
}

export const skillsHandlers = [
  http.get('*/api/v2/skills', () => HttpResponse.json({ skills: db.skills })),

  http.post('*/api/v2/skills', () =>
    HttpResponse.json({ synced: db.skills.length }),
  ),

  http.get('*/api/v2/skills/:skillId', ({ params }) => {
    const skill = findSkill(params.skillId as string);
    if (!skill) {
      return HttpResponse.json({ error: 'Skill not found' }, { status: 404 });
    }
    return HttpResponse.json({
      skill,
      recentExecutions: [],
      feedbackItems: [],
      feedbackByCategory: [],
      feedbackByAgent: [],
      analysisCycles: [],
      improvementCycles: [],
      projectContextFiles: [],
      contextFiles: db.skillDocuments.filter((d) => d.skillId === skill.id),
      executionsBySession: [],
    });
  }),

  http.patch('*/api/v2/skills/:skillId', async ({ params, request }) => {
    const skill = findSkill(params.skillId as string);
    if (!skill) {
      return HttpResponse.json({ error: 'Skill not found' }, { status: 404 });
    }
    Object.assign(skill, await request.json());
    return HttpResponse.json(skill);
  }),

  http.get('*/api/v2/skills/:skillId/executions', ({ params, request }) => {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const all = db.skillExecutions.filter((e) => e.skillId === params.skillId);
    return HttpResponse.json({
      executions: all.slice(offset, offset + limit),
      total: all.length,
    });
  }),

  http.get('*/api/v2/skills/:skillId/analysis', ({ params, request }) => {
    if (new URL(request.url).searchParams.get('preview') === '1') {
      return HttpResponse.json({ prompt: `# Analyse skill ${params.skillId}` });
    }
    return HttpResponse.json({
      cycles: db.skillAnalysisCycles.filter(
        (c) => c.skillId === params.skillId,
      ),
    });
  }),

  http.post(
    '*/api/v2/skills/:skillId/analysis',
    async ({ params, request }) => {
      const body = (await request.json()) as {
        model: string;
        customPrompt?: string;
      };
      const skillId = params.skillId as string;
      const cycle: SkillAnalysisCycle = {
        id: `skill-cycle-${db.skillAnalysisCycles.length + 1}`,
        skillId,
        cycleNumber:
          db.skillAnalysisCycles.filter((c) => c.skillId === skillId).length +
          1,
        triggerType: 'manual',
        sessionsAnalyzed: [],
        feedbackAnalyzed: [],
        analysisPrompt: body.customPrompt ?? `# Analyse skill ${skillId}`,
        analysisResponse: null,
        fixPrompt: null,
        recommendations: null,
        currentStatus: null,
        growthOpportunities: null,
        phaseGrowthOpportunities: null,
        status: 'analyzing',
        createdAt: new Date().toISOString(),
        completedAt: null,
        streamEntries: null,
        model: null,
        cliSessionId: null,
      };
      db.skillAnalysisCycles = [cycle, ...db.skillAnalysisCycles];
      db.skillAnalysisRequests.push(body);
      return HttpResponse.json(cycle, { status: 201 });
    },
  ),

  http.post(
    '*/api/v2/skills/:skillId/analysis/:cycleId',
    async ({ params, request }) => {
      const cycle = db.skillAnalysisCycles.find((c) => c.id === params.cycleId);
      if (!cycle) {
        return HttpResponse.json({ error: 'Cycle not found' }, { status: 404 });
      }
      if (cycle.status !== 'awaiting_review') {
        return HttpResponse.json(
          { error: 'Cycle is not awaiting review' },
          { status: 400 },
        );
      }
      const body = (await request.json()) as { fixPrompt?: string };
      cycle.fixPrompt = body.fixPrompt ?? cycle.fixPrompt;
      cycle.status = 'applying';
      return HttpResponse.json({ status: 'applying' });
    },
  ),

  http.patch('*/api/v2/skills/:skillId/analysis/:cycleId', ({ params }) => {
    const cycle = db.skillAnalysisCycles.find((c) => c.id === params.cycleId);
    if (!cycle) {
      return HttpResponse.json({ error: 'Cycle not found' }, { status: 404 });
    }
    return HttpResponse.json({ ok: true, status: 'cancelling' });
  }),

  http.delete('*/api/v2/skills/:skillId/analysis/:cycleId', ({ params }) => {
    db.skillAnalysisCycles = db.skillAnalysisCycles.filter(
      (c) => c.id !== params.cycleId,
    );
    return HttpResponse.json({ ok: true });
  }),

  http.post(
    '*/api/v2/skills/:skillId/attachments',
    async ({ params, request }) => {
      const file = (await request.formData()).get('file');
      if (!(file instanceof File)) {
        return HttpResponse.json(
          { error: 'No file provided' },
          { status: 400 },
        );
      }
      if (!/\.(xlsx|pptx|md|txt|jpe?g|png)$/i.test(file.name)) {
        return HttpResponse.json(
          { error: `Unsupported file type: ${file.name}` },
          { status: 400 },
        );
      }
      const doc = {
        id: `doc-${db.skillDocuments.length + 1}`,
        skillId: params.skillId as string,
        filename: file.name,
        mimeType: 'text/markdown',
        fileSize: file.size,
        textPath: null,
        createdAt: new Date().toISOString(),
      };
      db.skillDocuments.push(doc);
      db.documentText[doc.id] = await file.text();
      return HttpResponse.json(doc, { status: 201 });
    },
  ),

  http.get('*/api/v2/skills/:skillId/attachments/:fileId', ({ params }) => {
    const doc = db.skillDocuments.find((d) => d.id === params.fileId);
    if (!doc) {
      return HttpResponse.json({ error: 'File not found' }, { status: 404 });
    }
    return HttpResponse.json({
      filename: doc.filename,
      extractedText: db.documentText[doc.id] ?? '',
    });
  }),

  http.delete('*/api/v2/skills/:skillId/attachments/:fileId', ({ params }) => {
    db.skillDocuments = db.skillDocuments.filter((d) => d.id !== params.fileId);
    return HttpResponse.json({ ok: true });
  }),

  http.get('*/api/v2/projects/attachments', ({ request }) => {
    const project = new URL(request.url).searchParams.get('project');
    return HttpResponse.json({
      files: db.projectDocuments.filter((d) => d.project === project),
    });
  }),

  http.post('*/api/v2/projects/attachments', async ({ request }) => {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return HttpResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    const doc = {
      id: `pdoc-${db.projectDocuments.length + 1}`,
      project: String(form.get('project')),
      filename: file.name,
      mimeType: 'text/markdown',
      fileSize: file.size,
      textPath: null,
      createdAt: new Date().toISOString(),
    };
    db.projectDocuments.push(doc);
    db.documentText[doc.id] = await file.text();
    return HttpResponse.json(doc, { status: 201 });
  }),

  http.get('*/api/v2/projects/attachments/:fileId', ({ params }) => {
    const doc = db.projectDocuments.find((d) => d.id === params.fileId);
    if (!doc) {
      return HttpResponse.json({ error: 'File not found' }, { status: 404 });
    }
    return HttpResponse.json({
      filename: doc.filename,
      extractedText: db.documentText[doc.id] ?? '',
    });
  }),

  http.delete('*/api/v2/projects/attachments/:fileId', ({ params }) => {
    db.projectDocuments = db.projectDocuments.filter(
      (d) => d.id !== params.fileId,
    );
    return HttpResponse.json({ ok: true });
  }),
];
