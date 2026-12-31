import { beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from '@/lib/db/database';
import {
  computeSkillId,
  registerSkillExecutions,
} from '@/lib/services/skill-executions';
import {
  insertAgent,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import {
  createAnalysisCycle,
  deleteAnalysisCycle,
  listAnalysisCycles,
} from './skill-analysis-cycles';
import {
  getSkillDetail,
  listSkillExecutions,
  listSkillFeedbackIds,
  listSkills,
  updateSkillConfig,
} from './skill-registry';

const invocation = (id: string, skill: string, startTime: string) => ({
  id,
  skill,
  args: null,
  startTime,
  endTime: null,
  durationMs: 1000,
});

function insertFeedback(id: string, sessionId: string, agentId: string) {
  getDatabase()
    .prepare(
      'INSERT INTO feedback_items (id, session_id, agent_id, category, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(id, sessionId, agentId, 'other', 'Note', Date.now());
}

beforeEach(async () => {
  const db = getDatabase();
  for (const table of [
    'skill_analysis_cycles',
    'skill_executions',
    'skills',
    'feedback_items',
  ]) {
    db.prepare(`DELETE FROM ${table}`).run();
  }
  await resetSessions();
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

    const skills = await listSkills();
    expect(skills.map((s) => [s.name, s.totalExecutions])).toEqual([
      ['code-review', 2],
      ['deploy', 1],
    ]);
    expect(skills[0].id).toBe(computeSkillId('proj', 'code-review'));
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
    const skillId = computeSkillId('proj', 'review');

    const page = listSkillExecutions(skillId, { limit: 2, offset: 0 });
    expect(page.total).toBe(3);
    expect(page.executions.map((e) => e.invocationId)).toEqual(['i3', 'i2']);
    expect(page.executions[0].agentName).toBe('Reviewer');
    expect(
      listSkillExecutions(skillId, { limit: 2, offset: 2 }).executions,
    ).toHaveLength(1);
  });

  it("collects the feedback left on the skill's own agents", async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [invocation('i1', 'review', '2026-01-01T00:00:00Z')],
      },
    ]);
    insertFeedback('f1', 's1', 'a1');
    insertFeedback('f2', 's1', 'a-other');

    expect(listSkillFeedbackIds(computeSkillId('proj', 'review'))).toEqual([
      'f1',
    ]);
  });

  it('updates the self-healing settings and reports unknown skills', async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [invocation('i1', 'review', '2026-01-01T00:00:00Z')],
      },
    ]);
    const skillId = computeSkillId('proj', 'review');

    expect(
      updateSkillConfig(skillId, {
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
      updateSkillConfig('missing', { selfHealingEnabled: true }),
    ).toBeNull();
    expect(await getSkillDetail('missing')).toBeNull();
  });

  it('creates, lists and deletes analysis cycles', async () => {
    await registerSkillExecutions('s1', 'proj', [
      {
        id: 'a1',
        skillInvocations: [invocation('i1', 'review', '2026-01-01T00:00:00Z')],
      },
    ]);
    const skillId = computeSkillId('proj', 'review');

    const cycle = createAnalysisCycle(
      skillId,
      1,
      'manual',
      'Analyze',
      ['s1'],
      [],
    );
    expect(cycle).toMatchObject({ status: 'analyzing', cycleNumber: 1 });
    expect(listAnalysisCycles(skillId).map((c) => c.id)).toEqual([cycle.id]);
    expect((await getSkillDetail(skillId))?.skill.lastAnalysisStatus).toBe(
      'analyzing',
    );

    deleteAnalysisCycle(cycle.id);
    expect(listAnalysisCycles(skillId)).toEqual([]);
  });
});
