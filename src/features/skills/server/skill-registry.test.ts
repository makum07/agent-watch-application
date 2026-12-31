import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { feedbackItems, improvementCycles } from '@/lib/db/schema/feedback';
import {
  projectContextFiles,
  skillAnalysisCycles,
  skillContextFiles,
  skills,
} from '@/lib/db/schema/skills';
import {
  computeSkillId,
  registerSkillExecutions,
} from '@/lib/services/skill-executions';
import { addCustomSource } from '@/lib/sources';
import {
  fixtureOwner,
  insertAgent,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import {
  createAnalysisCycle,
  deleteAnalysisCycle,
  listAnalysisCycles,
  updateAnalysisCycle,
} from './skill-analysis-cycles';
import {
  checkSelfHealingThreshold,
  getSkillDetail,
  listSkillExecutions,
  listSkillFeedbackIds,
  listSkills,
  updateSkillConfig,
} from './skill-registry';
import {
  createProjectContextFile,
  listProjectContextFiles,
} from './project-context';

const day = (n: number) => Date.UTC(2026, 0, n);

const invocation = (
  id: string,
  skill: string,
  startTime: string,
  durationMs: number | null = 1000,
) => ({
  id,
  skill,
  args: null,
  startTime,
  endTime: null,
  durationMs,
});

const iso = (n: number) => new Date(day(n)).toISOString();
const skillId = (name: string, source = 'default', project = 'proj') =>
  computeSkillId(source, project, name);

async function insertFeedback(
  id: string,
  sessionId: string,
  agentId: string,
  opts: { category?: string; agentName?: string; createdAt?: number } = {},
) {
  await getDb()
    .insert(feedbackItems)
    .values({
      id,
      userId: me,
      sessionId,
      agentId,
      category: opts.category ?? 'other',
      text: `Note ${id}`,
      agentName: opts.agentName ?? null,
      createdAt: opts.createdAt ?? Date.now(),
    });
}

async function insertCycle(
  id: string,
  skill: string,
  status: string,
  createdAt: number,
  completedAt: number | null = null,
) {
  await getDb().insert(skillAnalysisCycles).values({
    id,
    userId: me,
    skillId: skill,
    cycleNumber: 1,
    analysisPrompt: 'p',
    status,
    createdAt,
    completedAt,
  });
}

beforeAll(() => {
  // A second data source, with the id `wsl`.
  addCustomSource('WSL', '/nonexistent/wsl/.claude');
});

let me: string;
beforeEach(async () => {
  me = await fixtureOwner();
  const db = getDb();
  await db.delete(skillAnalysisCycles);
  await db.delete(skillContextFiles);
  await db.delete(projectContextFiles);
  await db.delete(feedbackItems);
  await db.delete(improvementCycles);
  await resetSessions();
  await db.delete(skills);
  await insertSession('s1');
  await insertSession('s2');
});

describe('skill registry', () => {
  it('indexes invocations by normalized name and summarizes them per skill', async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [
          invocation('i1', 'Code_Review', '2026-01-01T00:00:00Z'),
          invocation('i2', 'code-review', '2026-01-02T00:00:00Z'),
        ],
      },
    ]);
    await registerSkillExecutions('s2', 'proj', [
      {
        id: 'a2',
        skillInvocations: [invocation('i1', 'deploy', '2026-01-03T00:00:00Z')],
      },
    ]);

    const list = await listSkills(me);
    expect(list.map((s) => [s.name, s.totalExecutions])).toEqual([
      ['code-review', 2],
      ['deploy', 1],
    ]);
    expect(list[0].id).toBe(skillId('code-review'));
  });

  it('computes the statistics across several sessions and agents', async () => {
    await insertSession('s3');
    await insertAgent({ id: 'a1', sessionId: 's1', description: 'Reviewer' });
    await insertAgent({ id: 'a2', sessionId: 's1', description: 'Helper' });
    await insertAgent({ id: 'a3', sessionId: 's2' });
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [
          invocation('i1', 'review', iso(1), 1000),
          invocation('i2', 'review', iso(2), 3000),
        ],
      },
      {
        id: 'a2',
        skillInvocations: [invocation('i3', 'review', iso(3), null)],
      },
    ]);
    await registerSkillExecutions('s2', 'proj', [
      {
        id: 'a3',
        skillInvocations: [
          invocation('i4', 'review', iso(4), 2000),
          invocation('i5', 'deploy', iso(5)),
        ],
      },
    ]);
    // Session-level feedback: s1 ran review three times, but each item counts once.
    await insertFeedback('f1', 's1', 'a1', { category: 'bug' });
    await insertFeedback('f2', 's1', 'a2', { category: 'bug' });
    await insertFeedback('f3', 's2', 'a3');
    await insertFeedback('f4', 's3', 'x');
    // A completed cycle between i2 and i3, then a newer one still running.
    await insertCycle('c1', skillId('review'), 'completed', day(2), day(2) + 1);
    await insertCycle('c2', skillId('review'), 'analyzing', day(6));

    const [deploy, review] = await listSkills(me);

    expect(review).toMatchObject({
      name: 'review',
      totalExecutions: 4,
      totalSessions: 2,
      totalFeedback: 3,
      avgDurationMs: 2000,
      executionsSinceLastCycle: 2,
      lastExecutionAt: iso(4),
      lastAnalysisAt: new Date(day(6)).toISOString(),
      lastAnalysisStatus: 'analyzing',
      selfHealingEnabled: false,
    });
    expect(deploy).toMatchObject({
      name: 'deploy',
      totalExecutions: 1,
      totalSessions: 1,
      totalFeedback: 1,
      executionsSinceLastCycle: 1,
      lastAnalysisAt: null,
      lastAnalysisStatus: null,
    });
  });

  it('lists skills by project and name in byte order, per data source', async () => {
    await insertSession('w1', undefined, 'wsl');
    await registerSkillExecutions('s1', 'alpha', [
      { id: 'a1', skillInvocations: [invocation('i1', 'b', iso(1))] },
    ]);
    await registerSkillExecutions('s1', 'Zeta', [
      { id: 'a1', skillInvocations: [invocation('i2', 'a', iso(1))] },
    ]);
    await registerSkillExecutions('s1', 'alpha', [
      { id: 'a1', skillInvocations: [invocation('i3', 'a', iso(1))] },
    ]);
    // The same project and skill in another source is another skill.
    await registerSkillExecutions(
      'w1',
      'alpha',
      [{ id: 'a9', skillInvocations: [invocation('i1', 'b', iso(1))] }],
      'wsl',
    );

    expect((await listSkills(me)).map((s) => `${s.project}/${s.name}`)).toEqual(
      ['Zeta/a', 'alpha/a', 'alpha/b'],
    );
    expect(
      (await listSkills(me, { project: 'alpha' })).map((s) => s.name),
    ).toEqual(['a', 'b']);
    const wsl = await listSkills(me, undefined, 'wsl');
    expect(wsl.map((s) => [s.id, s.totalExecutions])).toEqual([
      [skillId('b', 'wsl', 'alpha'), 1],
    ]);
    expect(skillId('b', 'wsl', 'alpha')).not.toBe(
      skillId('b', 'default', 'alpha'),
    );
  });

  it('builds the detail page from executions, feedback and cycles', async () => {
    await insertSession('s3');
    await insertAgent({ id: 'a1', sessionId: 's1', description: 'Reviewer' });
    await insertAgent({ id: 'a3', sessionId: 's2' });
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [
          invocation('i1', 'review', iso(1)),
          invocation('i2', 'review', iso(2)),
        ],
      },
    ]);
    await registerSkillExecutions('s2', 'proj', [
      { id: 'a3', skillInvocations: [invocation('i3', 'review', iso(3))] },
    ]);
    await insertFeedback('f1', 's1', 'a1', { category: 'bug', createdAt: 1 });
    await insertFeedback('f2', 's1', 'a1', {
      agentName: 'Named',
      createdAt: 2,
    });
    await insertFeedback('f3', 's2', 'a3', { category: 'bug', createdAt: 3 });
    await insertFeedback('f4', 's3', 'a1', { createdAt: 4 });
    await getDb()
      .insert(improvementCycles)
      .values({
        id: 'ic1',
        userId: me,
        sessionId: 's1',
        cycleNumber: 1,
        feedbackIds: ['f1', 'f4'],
        generatedPrompt: 'Fix it',
        status: 'completed',
        createdAt: 5,
        fileChanges: [{ file: 'a.md', action: 'edit' }],
      });
    await insertCycle('c1', skillId('review'), 'completed', 6, 7);
    await createProjectContextFile(
      me,
      'proj',
      'guide.md',
      'text/markdown',
      3,
      '/r',
      '/t',
      'abc',
    );
    await createProjectContextFile(
      me,
      'proj',
      'wsl.md',
      'text/markdown',
      3,
      '/r',
      '/t',
      'abc',
      'wsl',
    );

    const detail = await getSkillDetail(me, skillId('review'));
    if (!detail) throw new Error('no detail');

    expect(
      detail.recentExecutions.map((e) => [e.invocationId, e.feedbackCount]),
    ).toEqual([
      ['i3', 1],
      ['i2', 2],
      ['i1', 2],
    ]);
    expect(detail.executionsBySession.map((e) => e.agentName)).toEqual([
      null,
      'Reviewer',
      'Reviewer',
    ]);
    expect(detail.feedbackByCategory).toEqual([
      expect.objectContaining({ category: 'bug', count: 2, percentage: 67 }),
      expect.objectContaining({ category: 'other', count: 1, percentage: 33 }),
    ]);
    expect(detail.feedbackByAgent).toEqual([
      { agentName: 'Named', count: 1 },
      { agentName: 'Reviewer', count: 1 },
      { agentName: 'a3', count: 1 },
    ]);
    // f1–f3 from the skill's sessions, newest first, then f4 that a cycle addressed.
    expect(detail.feedbackItems.map((f) => f.id)).toEqual([
      'f3',
      'f2',
      'f1',
      'f4',
    ]);
    expect(detail.improvementCycles).toEqual([
      expect.objectContaining({
        id: 'ic1',
        feedbackIds: ['f1', 'f4'],
        fileChanges: JSON.stringify([{ file: 'a.md', action: 'edit' }]),
      }),
    ]);
    expect(detail.analysisCycles.map((c) => c.id)).toEqual(['c1']);
    expect(detail.projectContextFiles.map((f) => f.filename)).toEqual([
      'guide.md',
    ]);
    expect(detail.skill.totalFeedback).toBe(3);
  });

  it('pages executions newest first, with the agent name', async () => {
    await insertAgent({ id: 'a1', sessionId: 's1', description: 'Reviewer' });
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [
          invocation('i1', 'review', '2026-01-01T00:00:00Z'),
          invocation('i2', 'review', '2026-01-02T00:00:00Z'),
          invocation('i3', 'review', '2026-01-03T00:00:00Z'),
        ],
      },
    ]);

    const page = (await listSkillExecutions(me, skillId('review'), {
      limit: 2,
      offset: 0,
    }))!;
    expect(page.total).toBe(3);
    expect(page.executions.map((e) => e.invocationId)).toEqual(['i3', 'i2']);
    expect(page.executions[0].agentName).toBe('Reviewer');
    expect(
      (
        await listSkillExecutions(me, skillId('review'), {
          limit: 2,
          offset: 2,
        })
      )?.executions,
    ).toHaveLength(1);
  });

  it("collects the feedback left on the skill's own agents", async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [invocation('i1', 'review', '2026-01-01T00:00:00Z')],
      },
    ]);
    await insertFeedback('f1', 's1', 'a1');
    await insertFeedback('f2', 's1', 'a-other');

    expect(await listSkillFeedbackIds(me, skillId('review'))).toEqual(['f1']);
  });

  it('updates the self-healing settings and reports unknown skills', async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [invocation('i1', 'review', '2026-01-01T00:00:00Z')],
      },
    ]);

    expect(
      await updateSkillConfig(me, skillId('review'), {
        selfHealingEnabled: true,
        selfHealingMode: 'analysis_and_fix',
        selfHealingThreshold: 3,
      }),
    ).toMatchObject({
      selfHealingEnabled: true,
      selfHealingMode: 'analysis_and_fix',
      selfHealingThreshold: 3,
    });
    expect(
      await updateSkillConfig(me, 'missing', { selfHealingEnabled: true }),
    ).toBeNull();
    expect(await getSkillDetail(me, 'missing')).toBeNull();
  });

  it('reaches the self-healing threshold on executions since the last completed cycle', async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [
          invocation('i1', 'review', iso(1)),
          invocation('i2', 'review', iso(3)),
          invocation('i3', 'review', iso(4)),
        ],
      },
    ]);
    const id = skillId('review');
    expect(await checkSelfHealingThreshold(me, id)).toBe(false);

    await updateSkillConfig(me, id, {
      selfHealingEnabled: true,
      selfHealingThreshold: 3,
    });
    expect(await checkSelfHealingThreshold(me, id)).toBe(true);

    await insertCycle('c1', id, 'completed', day(2), day(2));
    expect(await checkSelfHealingThreshold(me, id)).toBe(false);
  });
});

describe('skill analysis cycles', () => {
  beforeEach(async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [invocation('i1', 'review', '2026-01-01T00:00:00Z')],
      },
    ]);
  });

  it('creates, lists and deletes analysis cycles', async () => {
    const id = skillId('review');
    const cycle = await createAnalysisCycle(
      me,
      id,
      'manual',
      'Analyze',
      ['s1'],
      [],
    );
    expect(cycle).toMatchObject({
      status: 'analyzing',
      cycleNumber: 1,
      sessionsAnalyzed: ['s1'],
      feedbackAnalyzed: [],
    });
    expect((await listAnalysisCycles(me, id)).map((c) => c.id)).toEqual([
      cycle!.id,
    ]);
    expect((await getSkillDetail(me, id))?.skill.lastAnalysisStatus).toBe(
      'analyzing',
    );

    await deleteAnalysisCycle(me, cycle!.id);
    expect(await listAnalysisCycles(me, id)).toEqual([]);
  });

  it('gives cycles started at the same time different numbers', async () => {
    const id = skillId('review');
    const cycles = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        createAnalysisCycle(me, id, 'manual', `p${i}`, [], []),
      ),
    );
    expect(cycles.map((c) => c!.cycleNumber).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('stores the analysis result as JSON and strips NUL characters', async () => {
    const id = skillId('review');
    const cycle = await createAnalysisCycle(me, id, 'manual', 'p', [], []);
    await updateAnalysisCycle(me, cycle!.id, {
      status: 'completed',
      analysisResponse: 'done\u0000',
      recommendations: [
        {
          severity: 'high',
          title: 'Fix',
          rootCause: 'r',
          affectedComponent: 'c',
          proposedChange: 'p',
          selfCorrectionSignal: 's',
        } as never,
      ],
      streamEntries: [{ kind: 'system', text: 'a\u0000b' } as never],
    });

    const [stored] = await listAnalysisCycles(me, id);
    expect(stored).toMatchObject({
      status: 'completed',
      analysisResponse: 'done',
      recommendations: [expect.objectContaining({ title: 'Fix' })],
      streamEntries: [expect.objectContaining({ text: 'ab' })],
    });
    expect(stored.completedAt).not.toBeNull();
  });

  it('fails cycles that have been running for more than ten minutes', async () => {
    const id = skillId('review');
    await insertCycle('old', id, 'analyzing', Date.now() - 11 * 60 * 1000);
    await insertCycle('new', id, 'applying', Date.now() - 1000);

    const cycles = await listAnalysisCycles(me, id);
    expect(Object.fromEntries(cycles.map((c) => [c.id, c.status]))).toEqual({
      old: 'failed',
      new: 'applying',
    });
  });
});

describe('project context documents', () => {
  it('lists the documents of one data source', async () => {
    await createProjectContextFile(
      me,
      'proj',
      'a.md',
      'text/markdown',
      1,
      '/r',
      '/t',
      'x',
    );
    await createProjectContextFile(
      me,
      'proj',
      'b.md',
      'text/markdown',
      1,
      '/r',
      '/t',
      'x',
      'wsl',
    );

    expect(
      (await listProjectContextFiles(me, 'proj')).map((f) => f.filename),
    ).toEqual(['a.md']);
    expect(
      (await listProjectContextFiles(me, 'proj', 'wsl')).map((f) => f.filename),
    ).toEqual(['b.md']);
    const [row] = await getDb()
      .select({ sourceId: projectContextFiles.sourceId })
      .from(projectContextFiles)
      .where(eq(projectContextFiles.filename, 'b.md'));
    expect(row.sourceId).toBe('wsl');
  });
});

describe('skills of two users (ADR-0009)', () => {
  it("hides a skill nobody's own session ran, cycle or document points at", async () => {
    await registerSkillExecutions('s1', 'proj', [
      { id: 'a1', skillInvocations: [invocation('i1', 'review', iso(1))] },
    ]);
    const other = await createTestUser();
    const id = skillId('review');

    expect(await listSkills(other)).toEqual([]);
    expect(await getSkillDetail(other, id)).toBeNull();
    expect(
      await listSkillExecutions(other, id, { limit: 10, offset: 0 }),
    ).toBeNull();
    expect(await updateSkillConfig(other, id, { description: 'x' })).toBeNull();
    expect(
      await createAnalysisCycle(other, id, 'manual', 'p', [], []),
    ).toBeNull();
    expect(await checkSelfHealingThreshold(other, id)).toBe(false);
    expect((await getSkillDetail(me, id))?.skill.description).toBeNull();
  });

  it('shows a skill both ran with only each user’s own executions, feedback, cycles and documents', async () => {
    const other = await createTestUser();
    await insertSession('theirs', undefined, 'default', other);
    await registerSkillExecutions('s1', 'proj', [
      { id: 'a1', skillInvocations: [invocation('i1', 'review', iso(1))] },
    ]);
    await registerSkillExecutions('theirs', 'proj', [
      {
        id: 'b1',
        skillInvocations: [
          invocation('j1', 'review', iso(2)),
          invocation('j2', 'review', iso(3)),
        ],
      },
    ]);
    const id = skillId('review');
    await insertFeedback('mine', 's1', 'a1');
    await getDb().insert(feedbackItems).values({
      id: 'their-note',
      userId: other,
      sessionId: 'theirs',
      agentId: 'b1',
      category: 'bug',
      text: 'Their note',
      createdAt: 1,
    });
    const theirCycle = await createAnalysisCycle(
      other,
      id,
      'manual',
      'p',
      [],
      [],
    );
    await createProjectContextFile(
      other,
      'proj',
      'theirs.md',
      'text/markdown',
      1,
      '/r',
      '/t',
      'x',
    );

    const [mine] = await listSkills(me);
    const [theirs] = await listSkills(other);
    expect(mine).toMatchObject({
      id,
      totalExecutions: 1,
      totalFeedback: 1,
      lastAnalysisAt: null,
    });
    expect(theirs).toMatchObject({
      id,
      totalExecutions: 2,
      totalFeedback: 1,
      lastAnalysisStatus: 'analyzing',
    });

    const detail = (await getSkillDetail(me, id))!;
    expect(detail.recentExecutions.map((e) => e.sessionId)).toEqual(['s1']);
    expect(detail.feedbackItems.map((f) => f.id)).toEqual(['mine']);
    expect(detail.analysisCycles).toEqual([]);
    expect(detail.projectContextFiles).toEqual([]);
    expect(
      (await listSkillExecutions(me, id, { limit: 10, offset: 0 }))?.total,
    ).toBe(1);
    expect(await listSkillFeedbackIds(me, id)).toEqual(['mine']);
    expect(await listSkillFeedbackIds(other, id)).toEqual(['their-note']);

    // Their cycle cannot be read, changed or deleted by id.
    expect(await listAnalysisCycles(me, id)).toEqual([]);
    await updateAnalysisCycle(me, theirCycle!.id, { status: 'failed' });
    expect(await deleteAnalysisCycle(me, theirCycle!.id)).toBe(false);
    expect((await listAnalysisCycles(other, id))[0].status).toBe('analyzing');

    // Cycles are numbered per user.
    expect(
      (await createAnalysisCycle(me, id, 'manual', 'p', [], []))?.cycleNumber,
    ).toBe(1);
  });
});
