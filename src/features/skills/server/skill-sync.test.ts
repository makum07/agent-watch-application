import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db/client';
import { executionAnalysisCycles } from '@/lib/db/schema/analysis';
import { feedbackItems } from '@/lib/db/schema/feedback';
import { agents, conversations } from '@/lib/db/schema/sessions';
import {
  skillAnalysisCycles,
  skillContextFiles,
  skillExecutions,
  skills,
} from '@/lib/db/schema/skills';
import { forceReindex } from '@/lib/services/session-ingester';
import {
  computeSkillId,
  registerSkillExecutions,
} from '@/lib/services/skill-executions';
import { addCustomSource } from '@/lib/sources';
import {
  fixtureOwner,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import type { SkillInvocation } from '@/types/session';
import { listSkills } from './skill-registry';
import { syncSkillRegistry } from './skill-sync';

// Wrapped so a test can count how often sync re-indexes a session.
vi.mock('@/lib/services/session-ingester', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/lib/services/session-ingester')>();
  return { ...original, forceReindex: vi.fn(original.forceReindex) };
});

const PROJECTS_DIR = () =>
  path.join(process.env.CLAUDE_HOME!, 'projects', 'C--work-shop');

const invocation = (id: string, skill: string): SkillInvocation => ({
  id,
  skill,
  args: null,
  startTime: '2026-01-01T00:00:00.000Z',
  endTime: null,
  durationMs: 1000,
});

async function insertSkillAgent(
  id: string,
  sessionId: string,
  skillInvocations: SkillInvocation[],
) {
  await getDb().insert(agents).values({
    id,
    sessionId,
    conversationId: id,
    type: 'subagent',
    skillInvocations,
  });
}

async function insertSkill(id: string, project: string, name: string) {
  await getDb().insert(skills).values({
    id,
    sourceId: 'default',
    project,
    name,
    createdAt: 1,
    updatedAt: 1,
  });
}

async function skillsOf(sourceId: string) {
  const rows = await getDb()
    .select({ project: skills.project, name: skills.name })
    .from(skills)
    .where(eq(skills.sourceId, sourceId));
  return rows.map((r) => `${r.project}/${r.name}`).sort();
}

beforeAll(() => {
  // A second data source, with the id `wsl`.
  addCustomSource('WSL', '/nonexistent/wsl/.claude');
});

let me: string;
beforeEach(async () => {
  me = await fixtureOwner();
  fs.rmSync(PROJECTS_DIR(), { recursive: true, force: true });
  vi.mocked(forceReindex).mockClear();
  const db = getDb();
  await db.delete(skillAnalysisCycles);
  await db.delete(skillContextFiles);
  await db.delete(feedbackItems);
  await resetSessions();
  await db.delete(skills);
});

describe('syncSkillRegistry', () => {
  it('re-indexes a session that ran a skill once, then leaves it alone', async () => {
    const sessionId = '11111111-2222-3333-4444-555555555555';
    fs.mkdirSync(PROJECTS_DIR(), { recursive: true });
    fs.writeFileSync(
      path.join(PROJECTS_DIR(), `${sessionId}.jsonl`),
      [
        {
          type: 'user',
          uuid: 'u1',
          timestamp: '2026-01-01T00:00:00.000Z',
          message: { role: 'user', content: 'Review the billing module' },
        },
        {
          type: 'assistant',
          uuid: 'a1',
          timestamp: '2026-01-01T00:00:01.000Z',
          message: {
            role: 'assistant',
            model: 'claude-sonnet-5',
            content: [
              {
                type: 'tool_use',
                id: 'skill-1',
                name: 'Skill',
                input: { skill: 'Code_Review' },
              },
            ],
          },
        },
        {
          type: 'user',
          uuid: 'u2',
          timestamp: '2026-01-01T00:00:03.000Z',
          message: {
            role: 'user',
            content: [
              { type: 'tool_result', tool_use_id: 'skill-1', content: 'done' },
            ],
          },
        },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n'),
    );

    expect(await syncSkillRegistry(me)).toBe(1);
    expect(forceReindex).toHaveBeenCalledTimes(1);
    expect((await listSkills(me)).map((s) => s.name)).toEqual(['code-review']);

    // An analysis of the session must survive the next sync.
    await getDb().insert(executionAnalysisCycles).values({
      id: 'ea1',
      userId: me,
      sessionId,
      cycleNumber: 1,
      analysisPrompt: 'p',
      createdAt: 1,
    });

    expect(await syncSkillRegistry(me)).toBe(1);
    expect(forceReindex).toHaveBeenCalledTimes(1);
    expect(await getDb().select().from(executionAnalysisCycles)).toHaveLength(
      1,
    );
  });

  it("rebuilds only the source's skill index and keeps cycles, documents and feedback", async () => {
    const db = getDb();
    await insertSession('s1', path.join('/x', 'proj', 's1.jsonl'));
    // Indexed under an older display name for its project folder.
    await insertSession(
      's2',
      path.join('/x', 'C--Users-bob-myproj', 's2.jsonl'),
    );
    await db
      .update(conversations)
      .set({ project: 'stale' })
      .where(eq(conversations.id, 's2'));
    await insertSession('w1', path.join('/y', 'proj', 'w1.jsonl'), 'wsl');

    await insertSkillAgent('a1', 's1', [
      invocation('i1', 'review'),
      invocation('i2', 'review'),
    ]);
    await insertSkillAgent('a2', 's2', [invocation('i3', 'review')]);
    await insertSkillAgent('a3', 's1', []);
    await insertSkillAgent('aw', 'w1', [invocation('i1', 'review')]);
    await registerSkillExecutions(
      'w1',
      'proj',
      [{ id: 'aw', skillInvocations: [invocation('i1', 'review')] }],
      'wsl',
    );

    // An execution whose invocation is gone from the index, under its own skill.
    await registerSkillExecutions('s1', 'proj', [
      { id: 'a1', skillInvocations: [invocation('i9', 'ghost')] },
    ]);
    // The same skill under the project's old name, with an analysis cycle.
    const oldId = computeSkillId('default', 'old-proj', 'review');
    await insertSkill(oldId, 'old-proj', 'review');
    await db.insert(skillAnalysisCycles).values({
      id: 'c1',
      userId: me,
      skillId: oldId,
      cycleNumber: 1,
      analysisPrompt: 'p',
      createdAt: 1,
    });
    // A skill with nothing but an attached document.
    const documentedId = computeSkillId('default', 'proj', 'documented');
    await insertSkill(documentedId, 'proj', 'documented');
    await db.insert(skillContextFiles).values({
      id: 'd1',
      userId: me,
      skillId: documentedId,
      filename: 'notes.md',
      mimeType: 'text/markdown',
      fileSize: 1,
      rawPath: '/r',
      extractedText: 'x',
      createdAt: 1,
    });
    await db.insert(executionAnalysisCycles).values({
      id: 'ea1',
      userId: me,
      sessionId: 's1',
      cycleNumber: 1,
      analysisPrompt: 'p',
      createdAt: 1,
    });
    await db.insert(feedbackItems).values({
      id: 'f1',
      userId: me,
      sessionId: 's1',
      agentId: 'a1',
      category: 'other',
      text: 'Note',
      createdAt: 1,
    });

    expect(await syncSkillRegistry(me)).toBe(3);

    const [s2] = await db
      .select({ project: conversations.project })
      .from(conversations)
      .where(eq(conversations.id, 's2'));
    expect(s2.project).toBe('myproj');
    expect(await skillsOf('default')).toEqual([
      'myproj/review',
      'proj/documented',
      'proj/review',
    ]);
    expect(await skillsOf('wsl')).toEqual(['proj/review']);

    const reviewId = computeSkillId('default', 'proj', 'review');
    const executions = await db
      .select({ skillId: skillExecutions.skillId })
      .from(skillExecutions);
    expect(executions.map((e) => e.skillId).sort()).toEqual(
      [
        reviewId,
        reviewId,
        computeSkillId('default', 'myproj', 'review'),
        computeSkillId('wsl', 'proj', 'review'),
      ].sort(),
    );
    // The cycle moved to the skill that has the most executions.
    const [cycle] = await db.select().from(skillAnalysisCycles);
    expect(cycle.skillId).toBe(reviewId);
    expect(await db.select().from(executionAnalysisCycles)).toHaveLength(1);
    expect(await db.select().from(skillContextFiles)).toHaveLength(1);
    expect(await db.select().from(feedbackItems)).toHaveLength(1);
  });

  it('runs one sync per source at a time', async () => {
    await insertSession('s1', path.join('/x', 'proj', 's1.jsonl'));
    await insertSkillAgent('a1', 's1', [invocation('i1', 'review')]);

    expect(
      await Promise.all([syncSkillRegistry(me), syncSkillRegistry(me)]),
    ).toEqual([1, 1]);
    expect(await skillsOf('default')).toEqual(['proj/review']);
  });
});

describe('listSkills', () => {
  it('registers executions of agents indexed since the last sync, per source', async () => {
    await insertSession('s1', path.join('/x', 'proj', 's1.jsonl'));
    await insertSession('w1', path.join('/y', 'proj', 'w1.jsonl'), 'wsl');
    await insertSkillAgent('a1', 's1', [invocation('i1', 'review')]);
    await insertSkillAgent('aw', 'w1', [invocation('i1', 'deploy')]);

    expect(
      (await listSkills(me)).map((s) => [s.name, s.totalExecutions]),
    ).toEqual([['review', 1]]);
    expect(await skillsOf('wsl')).toEqual([]);
    expect((await listSkills(me, undefined, 'wsl')).map((s) => s.name)).toEqual(
      ['deploy'],
    );
  });
});

describe('a sync by another user', () => {
  it("leaves the first user's sessions, executions and cycles alone", async () => {
    await insertSession('s1', path.join('/x', 'proj', 's1.jsonl'));
    await insertSkillAgent('a1', 's1', [invocation('i1', 'review')]);
    expect(await syncSkillRegistry(me)).toBe(1);
    const reviewId = computeSkillId('default', 'proj', 'review');
    await getDb().insert(skillAnalysisCycles).values({
      id: 'c1',
      userId: me,
      skillId: reviewId,
      cycleNumber: 1,
      analysisPrompt: 'p',
      createdAt: 1,
    });
    const other = await createTestUser();

    expect(await syncSkillRegistry(other)).toBe(0);
    expect(await listSkills(other)).toEqual([]);

    expect(await getDb().select().from(skillExecutions)).toHaveLength(1);
    const [session] = await getDb().select().from(conversations);
    expect(session.userId).toBe(me);
    expect(
      (await listSkills(me)).map((s) => [s.id, s.totalExecutions]),
    ).toEqual([[reviewId, 1]]);
  });
});
