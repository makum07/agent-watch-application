import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { recordBreach } from '@/features/alerts/server/alert-store';
import { createAnalysisCycle as createExecutionAnalysis } from '@/features/execution-analysis/server/analysis-cycles';
import { startImprovementCycle } from '@/features/feedback/server/improvement-cycles';
import { createProjectContextFile } from '@/features/skills/server/project-context';
import { createAnalysisCycle as createSkillAnalysis } from '@/features/skills/server/skill-analysis-cycles';
import { createContextFile } from '@/features/skills/server/skill-documents';
import { listSkills } from '@/features/skills/server/skill-registry';
import { computeSkillId } from '@/lib/services/skill-executions';
import { requestWithCookie, signUpTestUser } from '@/testing/auth';
import * as alert from './alerts/[id]/route';
import * as alerts from './alerts/route';
import * as historyItem from './history/[sessionId]/route';
import * as history from './history/route';
import * as preference from './preferences/[key]/route';
import * as preferences from './preferences/route';
import * as projectDocument from './projects/attachments/[fileId]/route';
import * as projectDocuments from './projects/attachments/route';
import * as agentMessages from './sessions/[id]/agent-messages/route';
import * as agents from './sessions/[id]/agents/route';
import * as toolTimeline from './sessions/[id]/agents/[agentId]/tool-timeline/route';
import * as analysisCycle from './sessions/[id]/analysis/[cycleId]/route';
import * as analysis from './sessions/[id]/analysis/route';
import * as artifacts from './sessions/[id]/artifacts/route';
import * as exportRoute from './sessions/[id]/export/route';
import * as feedback from './sessions/[id]/feedback/route';
import * as file from './sessions/[id]/file/route';
import * as improvements from './sessions/[id]/improvements/route';
import * as session from './sessions/[id]/route';
import * as compare from './sessions/compare/route';
import * as sessions from './sessions/route';
import * as skillCycle from './skills/[skillId]/analysis/[cycleId]/route';
import * as skillAnalysis from './skills/[skillId]/analysis/route';
import * as skillDocument from './skills/[skillId]/attachments/[fileId]/route';
import * as skillExecutions from './skills/[skillId]/executions/route';
import * as skill from './skills/[skillId]/route';
import * as skills from './skills/route';
import * as snapshot from './workspaces/[sessionId]/[snapshotId]/route';
import * as latestSnapshot from './workspaces/[sessionId]/latest/route';
import * as snapshots from './workspaces/[sessionId]/route';

// B1-E3-8: two signed-in users, each with sessions, feedback, cycles,
// analyses, preferences, alerts and documents. Neither may see, change or
// delete the other's, even by guessing an id (ADR-0009). This goes through
// the route handlers the browser calls.

// Route handlers read the data source cookie through next/headers, which
// needs a Next.js request scope; these tests have none.
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));

const A_SESSION = 'aaaaaaaa-0000-4000-8000-000000000001';
const B_SESSION = 'bbbbbbbb-0000-4000-8000-000000000002';

/** A transcript that runs the `review` skill and mentions `word`. */
function writeSession(id: string, word: string) {
  const dir = path.join(process.env.CLAUDE_HOME!, 'projects', 'C--work-shop');
  fs.mkdirSync(dir, { recursive: true });
  const lines = [
    {
      type: 'user',
      uuid: `${id}-u1`,
      cwd: '/work/shop',
      timestamp: '2026-01-01T00:00:00.000Z',
      message: { role: 'user', content: `Review the ${word} module` },
    },
    {
      type: 'assistant',
      uuid: `${id}-a1`,
      timestamp: '2026-01-01T00:00:01.000Z',
      message: {
        role: 'assistant',
        model: 'claude-sonnet-5',
        content: [
          {
            type: 'tool_use',
            id: 'skill-1',
            name: 'Skill',
            input: { skill: 'review' },
          },
        ],
      },
    },
    {
      type: 'user',
      uuid: `${id}-u2`,
      timestamp: '2026-01-01T00:00:02.000Z',
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'skill-1', content: 'done' },
        ],
      },
    },
  ];
  fs.writeFileSync(
    path.join(dir, `${id}.jsonl`),
    lines.map((l) => JSON.stringify(l)).join('\n'),
  );
}

type Handler = (req: Request, context: unknown) => Promise<Response>;

/** Calls a route handler as a signed-in browser would. */
async function call(
  handler: unknown,
  cookie: string,
  url: string,
  params: Record<string, string> = {},
  init: { method?: string; body?: unknown } = {},
) {
  const response = await (handler as Handler)(
    requestWithCookie(url, cookie, {
      method: init.method ?? 'GET',
      headers: { 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    { params: Promise.resolve(params) },
  );
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* a download, not JSON */
  }
  return { status: response.status, body: body as Record<string, unknown> };
}

let a: { id: string; cookie: string };
let b: { id: string; cookie: string };
let agentId: string;
const ids = {} as {
  feedback: string;
  analysis: string;
  improvement: string;
  skillCycle: string;
  skillDocument: string;
  projectDocument: string;
  alert: string;
};
// Found once Ada's session is indexed: its project name depends on the platform.
let reviewSkill: string;
let project: string;

beforeAll(async () => {
  writeSession(A_SESSION, 'zebrafish');
  writeSession(B_SESSION, 'penguin');
  const first = await signUpTestUser({ name: 'Ada' });
  const second = await signUpTestUser({ name: 'Bob' });
  a = { id: first.user.id, cookie: first.cookie };
  b = { id: second.user.id, cookie: second.cookie };

  // Each user opens their own session, which makes it theirs.
  const opened = await call(
    session.GET,
    a.cookie,
    `/api/v2/sessions/${A_SESSION}`,
    { id: A_SESSION },
  );
  expect(opened.status).toBe(200);
  agentId = (opened.body.agents as { id: string }[])[0].id;
  expect(
    (
      await call(session.GET, b.cookie, `/api/v2/sessions/${B_SESSION}`, {
        id: B_SESSION,
      })
    ).status,
  ).toBe(200);

  const [review] = await listSkills(a.id);
  reviewSkill = review.id;
  project = review.project;

  // Ada's data, through the routes where they need no Claude CLI.
  const note = await call(
    feedback.POST,
    a.cookie,
    `/api/v2/sessions/${A_SESSION}/feedback`,
    { id: A_SESSION },
    { method: 'POST', body: { agentId, category: 'other', text: 'Ada only' } },
  );
  expect(note.status).toBe(201);
  ids.feedback = note.body.id as string;
  expect(
    (
      await call(
        snapshots.POST,
        a.cookie,
        `/api/v2/workspaces/${A_SESSION}`,
        { sessionId: A_SESSION },
        {
          method: 'POST',
          body: {
            id: 'ada-layout',
            isAutoSave: true,
            name: null,
            savedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await call(
        preference.PUT,
        a.cookie,
        '/api/v2/preferences/alertCostThreshold',
        { key: 'alertCostThreshold' },
        {
          method: 'PUT',
          body: { value: 50 },
        },
      )
    ).status,
  ).toBe(200);
  // And the ones a Claude CLI run or the threshold monitor would create.
  ids.analysis = (await createExecutionAnalysis(a.id, A_SESSION, 'p'))!.id;
  ids.improvement = (await startImprovementCycle(a.id, A_SESSION, {
    feedbackIds: [ids.feedback],
    prompt: 'p',
    snapshotSize: null,
    permissionMode: 'approve',
  }))!.id;
  ids.skillCycle = (await createSkillAnalysis(
    a.id,
    reviewSkill,
    'manual',
    'p',
    [],
    [],
  ))!.id;
  ids.skillDocument = (await createContextFile(
    a.id,
    reviewSkill,
    'a.md',
    'text/markdown',
    1,
    '/nowhere/a',
    '/nowhere/a.txt',
    'Ada notes',
  ))!.id;
  ids.projectDocument = (await createProjectContextFile(
    a.id,
    project,
    'p.md',
    'text/markdown',
    1,
    '/nowhere/p',
    '/nowhere/p.txt',
    'Ada project',
  ))!.id;
  const breach = await recordBreach(a.id, {
    sessionId: A_SESSION,
    source: 'Default',
    project: 'shop',
    title: 'Ada session',
    thresholdType: 'cost',
    thresholdValue: 5,
    actualValue: 6,
    sessionCost: 6,
    sessionTokens: 1,
    sessionDurationMs: 1,
  });
  ids.alert = breach.outcome === 'dismissed' ? '' : breach.alert.id;
});

describe("one user cannot see another user's data", () => {
  it('sessions: not listed, not found by search, not opened by URL', async () => {
    const list = await call(history.GET, b.cookie, '/api/v2/history');
    expect(
      (list.body.sessions as { sessionId: string }[]).map((s) => s.sessionId),
    ).toEqual([B_SESSION]);

    const found = await call(
      history.GET,
      b.cookie,
      '/api/v2/history?q=zebrafish',
    );
    expect(found.body.sessions).toEqual([]);
    const own = await call(
      history.GET,
      a.cookie,
      '/api/v2/history?q=zebrafish',
    );
    expect(
      (own.body.sessions as { sessionId: string }[]).map((s) => s.sessionId),
    ).toEqual([A_SESSION]);

    const onDisk = await call(sessions.GET, b.cookie, '/api/v2/sessions');
    expect((onDisk.body.sessions as { id: string }[]).map((s) => s.id)).toEqual(
      [B_SESSION],
    );

    const p = { id: A_SESSION };
    const url = `/api/v2/sessions/${A_SESSION}`;
    expect((await call(session.GET, b.cookie, url, p)).status).toBe(404);
    expect(
      (await call(session.DELETE, b.cookie, url, p, { method: 'DELETE' }))
        .status,
    ).toBe(404);
    expect((await call(agents.GET, b.cookie, `${url}/agents`, p)).status).toBe(
      404,
    );
    expect(
      (await call(exportRoute.GET, b.cookie, `${url}/export`, p)).status,
    ).toBe(404);
    expect(
      (await call(file.GET, b.cookie, `${url}/file?path=a.ts`, p)).status,
    ).toBe(404);
    expect(
      (
        await call(
          agentMessages.GET,
          b.cookie,
          `${url}/agent-messages?agentId=${agentId}`,
          p,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          toolTimeline.GET,
          b.cookie,
          `${url}/agents/${agentId}/tool-timeline`,
          { id: A_SESSION, agentId },
        )
      ).status,
    ).toBe(404);
    expect(
      (await call(artifacts.GET, b.cookie, `${url}/artifacts`, p)).body,
    ).toEqual({ artifacts: [] });
    expect(
      (
        await call(
          compare.GET,
          b.cookie,
          `/api/v2/sessions/compare?a=${B_SESSION}&b=${A_SESSION}`,
        )
      ).status,
    ).toBe(404);

    const historyUrl = `/api/v2/history/${A_SESSION}`;
    const hp = { sessionId: A_SESSION };
    expect((await call(historyItem.GET, b.cookie, historyUrl, hp)).status).toBe(
      404,
    );
    expect(
      (
        await call(historyItem.PUT, b.cookie, historyUrl, hp, {
          method: 'PUT',
          body: { isPinned: true },
        })
      ).status,
    ).toBe(404);
  });

  it('feedback: not listed, not added, not changed or deleted by id', async () => {
    const url = `/api/v2/sessions/${A_SESSION}/feedback`;
    const p = { id: A_SESSION };
    expect((await call(feedback.GET, b.cookie, url, p)).body).toEqual({
      items: [],
    });
    expect(
      (
        await call(feedback.POST, b.cookie, url, p, {
          method: 'POST',
          body: { agentId, category: 'other', text: 'Bob was here' },
        })
      ).status,
    ).toBe(404);
    // Guessing the id, through Ada's session or Bob's own.
    for (const session of [A_SESSION, B_SESSION]) {
      const itemUrl = `/api/v2/sessions/${session}/feedback?itemId=${ids.feedback}`;
      expect(
        (
          await call(
            feedback.PATCH,
            b.cookie,
            itemUrl,
            { id: session },
            { method: 'PATCH', body: { text: 'changed' } },
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await call(
            feedback.DELETE,
            b.cookie,
            itemUrl,
            { id: session },
            { method: 'DELETE' },
          )
        ).status,
      ).toBe(404);
    }
    const left = await call(feedback.GET, a.cookie, url, p);
    expect((left.body.items as { text: string }[]).map((i) => i.text)).toEqual([
      'Ada only',
    ]);
  });

  it('execution analyses and improvement cycles: not listed, cancelled or deleted by id', async () => {
    for (const session of [A_SESSION, B_SESSION]) {
      const p = { id: session };
      const base = `/api/v2/sessions/${session}`;
      expect(
        (
          await call(
            analysisCycle.PATCH,
            b.cookie,
            `${base}/analysis/${ids.analysis}`,
            { id: session, cycleId: ids.analysis },
            {
              method: 'PATCH',
              body: { action: 'cancel' },
            },
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await call(
            analysis.DELETE,
            b.cookie,
            `${base}/analysis?cycleId=${ids.analysis}`,
            p,
            { method: 'DELETE' },
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await call(improvements.PATCH, b.cookie, `${base}/improvements`, p, {
            method: 'PATCH',
            body: { action: 'cancel', cycleId: ids.improvement },
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await call(
            improvements.DELETE,
            b.cookie,
            `${base}/improvements?cycleId=${ids.improvement}`,
            p,
            { method: 'DELETE' },
          )
        ).status,
      ).toBe(404);
    }
    const base = `/api/v2/sessions/${A_SESSION}`;
    const p = { id: A_SESSION };
    expect(
      (await call(analysis.GET, b.cookie, `${base}/analysis`, p)).body,
    ).toEqual({ cycles: [] });
    expect(
      (await call(analysis.GET, b.cookie, `${base}/analysis?preview=1`, p))
        .status,
    ).toBe(404);
    expect(
      (
        await call(analysis.POST, b.cookie, `${base}/analysis`, p, {
          method: 'POST',
          body: {},
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(improvements.GET, b.cookie, `${base}/improvements`, p)).body,
    ).toEqual({ cycles: [] });
    expect(
      (
        await call(improvements.POST, b.cookie, `${base}/improvements`, p, {
          method: 'POST',
          body: {},
        })
      ).status,
    ).toBe(404);

    expect(
      (await call(analysis.GET, a.cookie, `${base}/analysis`, p)).body.cycles,
    ).toHaveLength(1);
    expect(
      (await call(improvements.GET, a.cookie, `${base}/improvements`, p)).body
        .cycles,
    ).toHaveLength(1);
  });

  it('workspace layouts: not read, saved over or deleted', async () => {
    const p = { sessionId: A_SESSION };
    expect(
      (
        await call(
          latestSnapshot.GET,
          b.cookie,
          `/api/v2/workspaces/${A_SESSION}/latest`,
          p,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          snapshots.GET,
          b.cookie,
          `/api/v2/workspaces/${A_SESSION}`,
          p,
        )
      ).body,
    ).toEqual({ snapshots: [] });
    expect(
      (
        await call(
          snapshots.POST,
          b.cookie,
          `/api/v2/workspaces/${A_SESSION}`,
          p,
          {
            method: 'POST',
            body: {
              id: 'bob-layout',
              isAutoSave: true,
              name: null,
              savedAt: '2026-01-01T00:00:00.000Z',
            },
          },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          snapshot.DELETE,
          b.cookie,
          `/api/v2/workspaces/${A_SESSION}/ada-layout`,
          { sessionId: A_SESSION, snapshotId: 'ada-layout' },
          {
            method: 'DELETE',
          },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          latestSnapshot.GET,
          a.cookie,
          `/api/v2/workspaces/${A_SESSION}/latest`,
          p,
        )
      ).body.id,
    ).toBe('ada-layout');
  });

  it('preferences and alerts: each user has their own', async () => {
    expect(
      (await call(preferences.GET, b.cookie, '/api/v2/preferences')).body
        .alertCostThreshold,
    ).toBe(5);
    expect(
      (await call(preferences.GET, a.cookie, '/api/v2/preferences')).body
        .alertCostThreshold,
    ).toBe(50);

    expect(
      (await call(alerts.GET, b.cookie, '/api/v2/alerts')).body,
    ).toMatchObject({ total: 0, alerts: [] });
    expect(
      (
        await call(
          alert.PATCH,
          b.cookie,
          `/api/v2/alerts/${ids.alert}`,
          { id: ids.alert },
          {
            method: 'PATCH',
            body: { status: 'dismissed' },
          },
        )
      ).status,
    ).toBe(404);
    expect(
      (await call(alerts.GET, a.cookie, '/api/v2/alerts')).body,
    ).toMatchObject({ total: 1, activeCount: 1 });
  });

  it("skills: each user's own executions, cycles and documents only", async () => {
    // Both ran `review`, so both see it, with their own numbers.
    const bobs = await call(skills.GET, b.cookie, '/api/v2/skills');
    expect(bobs.body.skills).toMatchObject([
      {
        id: reviewSkill,
        totalExecutions: 1,
        totalFeedback: 0,
        lastAnalysisAt: null,
      },
    ]);
    const sp = { skillId: reviewSkill };
    const detail = await call(
      skill.GET,
      b.cookie,
      `/api/v2/skills/${reviewSkill}`,
      sp,
    );
    expect(
      (detail.body.recentExecutions as { sessionId: string }[]).map(
        (e) => e.sessionId,
      ),
    ).toEqual([B_SESSION]);
    expect(detail.body).toMatchObject({
      feedbackItems: [],
      analysisCycles: [],
      contextFiles: [],
      improvementCycles: [],
    });
    expect(
      (
        await call(
          skillAnalysis.GET,
          b.cookie,
          `/api/v2/skills/${reviewSkill}/analysis`,
          sp,
        )
      ).body,
    ).toEqual({ cycles: [] });
    expect(
      (
        await call(
          skillExecutions.GET,
          b.cookie,
          `/api/v2/skills/${reviewSkill}/executions`,
          sp,
        )
      ).body,
    ).toMatchObject({ total: 1 });

    // Ada's cycle and documents, by id.
    const cp = { skillId: reviewSkill, cycleId: ids.skillCycle };
    const cycleUrl = `/api/v2/skills/${reviewSkill}/analysis/${ids.skillCycle}`;
    expect((await call(skillCycle.GET, b.cookie, cycleUrl, cp)).status).toBe(
      404,
    );
    expect(
      (
        await call(skillCycle.POST, b.cookie, cycleUrl, cp, {
          method: 'POST',
          body: {},
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(skillCycle.PATCH, b.cookie, cycleUrl, cp, {
          method: 'PATCH',
          body: { action: 'cancel' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(skillCycle.DELETE, b.cookie, cycleUrl, cp, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(404);
    const dp = { skillId: reviewSkill, fileId: ids.skillDocument };
    const docUrl = `/api/v2/skills/${reviewSkill}/attachments/${ids.skillDocument}`;
    expect((await call(skillDocument.GET, b.cookie, docUrl, dp)).status).toBe(
      404,
    );
    expect(
      (
        await call(skillDocument.DELETE, b.cookie, docUrl, dp, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(404);
    const pp = { fileId: ids.projectDocument };
    const projectUrl = `/api/v2/projects/attachments/${ids.projectDocument}`;
    expect(
      (await call(projectDocument.GET, b.cookie, projectUrl, pp)).status,
    ).toBe(404);
    expect(
      (
        await call(projectDocument.DELETE, b.cookie, projectUrl, pp, {
          method: 'DELETE',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          projectDocuments.GET,
          b.cookie,
          `/api/v2/projects/attachments?project=${encodeURIComponent(project)}`,
        )
      ).body,
    ).toEqual({ files: [] });

    // Ada still has all of it.
    const adas = await call(
      skill.GET,
      a.cookie,
      `/api/v2/skills/${reviewSkill}`,
      sp,
    );
    expect(adas.body).toMatchObject({
      feedbackItems: [{ id: ids.feedback }],
      analysisCycles: [{ id: ids.skillCycle }],
      contextFiles: [{ id: ids.skillDocument }],
      projectContextFiles: [{ id: ids.projectDocument }],
    });
  });

  it('a skill only another user ran is not found', async () => {
    const other = computeSkillId('default', project, 'nobody-else');
    expect(
      (
        await call(skill.GET, b.cookie, `/api/v2/skills/${other}`, {
          skillId: other,
        })
      ).status,
    ).toBe(404);
    // A skill id that exists, seen by a third user who ran nothing.
    const third = await signUpTestUser({ name: 'Cy' });
    const sp = { skillId: reviewSkill };
    expect(
      (await call(skills.GET, third.cookie, '/api/v2/skills')).body,
    ).toEqual({ skills: [] });
    expect(
      (await call(skill.GET, third.cookie, `/api/v2/skills/${reviewSkill}`, sp))
        .status,
    ).toBe(404);
    expect(
      (
        await call(
          skill.PATCH,
          third.cookie,
          `/api/v2/skills/${reviewSkill}`,
          sp,
          { method: 'PATCH', body: { description: 'x' } },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          skillAnalysis.GET,
          third.cookie,
          `/api/v2/skills/${reviewSkill}/analysis`,
          sp,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          skillExecutions.GET,
          third.cookie,
          `/api/v2/skills/${reviewSkill}/executions`,
          sp,
        )
      ).status,
    ).toBe(404);
  });
});
