import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { feedbackItems, improvementCycles } from '@/lib/db/schema/feedback';
import {
  fixtureOwner,
  insertAgent,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import type { Session } from '@/types/session';
import {
  buildPromptData,
  createAnalysisCycle,
  deleteAnalysisCycle,
  getAnalysisCycleStatus,
  listAnalysisCycles,
} from './analysis-cycles';
import { updateExecutionAnalysisCycle } from './analysis-runner';

let me: string;
beforeEach(async () => {
  await resetSessions();
  await getDb().delete(feedbackItems);
  await getDb().delete(improvementCycles);
  me = await fixtureOwner();
  await insertSession('s1');
  await insertSession('s2');
});

async function create(sessionId: string, prompt: string) {
  const cycle = await createAnalysisCycle(me, sessionId, prompt);
  if (!cycle) throw new Error(`Session ${sessionId} is not the user's`);
  return cycle;
}

describe('analysis cycles', () => {
  it('numbers new cycles per session and lists them newest first', async () => {
    const first = await create('s1', 'prompt one');
    await new Promise((r) => setTimeout(r, 2));
    const second = await create('s1', 'prompt two');
    await create('s2', 'other session');

    expect(first).toMatchObject({
      sessionId: 's1',
      cycleNumber: 1,
      status: 'analyzing',
      analysisPrompt: 'prompt one',
      executionFindings: null,
      streamEntries: null,
      completedAt: null,
    });
    expect(second.cycleNumber).toBe(2);
    expect((await listAnalysisCycles(me, 's1')).map((c) => c.id)).toEqual([
      second.id,
      first.id,
    ]);
  });

  it('gives cycles started at the same time different numbers', async () => {
    const cycles = await Promise.all(
      Array.from({ length: 5 }, (_, i) => create('s1', `p${i}`)),
    );
    expect(cycles.map((c) => c.cycleNumber).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('reports a cycle status, and null for another session’s cycle', async () => {
    const cycle = await create('s1', 'p');

    expect(await getAnalysisCycleStatus(me, 's1', cycle.id)).toBe('analyzing');
    expect(await getAnalysisCycleStatus(me, 's2', cycle.id)).toBeNull();
  });

  it('deletes only within the session', async () => {
    const cycle = await create('s1', 'p');

    expect(await deleteAnalysisCycle(me, 's2', cycle.id)).toBe(false);
    expect(await deleteAnalysisCycle(me, 's1', cycle.id)).toBe(true);
    expect(await listAnalysisCycles(me, 's1')).toEqual([]);
  });

  it('stores findings and stream entries as JSON, without NUL characters', async () => {
    const cycle = await create('s1', 'p');
    const finding = {
      title: 'Skipped\u0000 the tests',
      severity: 'high',
      agentId: 'a1',
    };

    await updateExecutionAnalysisCycle(me, cycle.id, {
      status: 'completed',
      analysisResponse: 'done\u0000',
      executionFindings: [finding] as never,
      streamEntries: [
        { id: 'e1', kind: 'text', timestamp: 1, text: 'hi\u0000' },
      ],
      model: 'claude-test',
    });

    const [stored] = await listAnalysisCycles(me, 's1');
    expect(stored).toMatchObject({
      status: 'completed',
      analysisResponse: 'done',
      executionFindings: [{ ...finding, title: 'Skipped the tests' }],
      streamEntries: [{ id: 'e1', kind: 'text', timestamp: 1, text: 'hi' }],
      model: 'claude-test',
      completedAt: expect.any(String),
    });
  });
});

describe('analysis prompt data', () => {
  it('reads feedback, improvement cycles, agent paths and earlier analyses from Postgres', async () => {
    await insertAgent({
      id: 'a1',
      sessionId: 's1',
      jsonlPath: '/recorded/a1.jsonl',
    });
    await getDb().insert(feedbackItems).values({
      id: 'f1',
      userId: me,
      sessionId: 's1',
      agentId: 'a1',
      category: 'missing_context',
      text: 'Read the spec',
      agentName: 'Planner',
      createdAt: 1,
    });
    await getDb()
      .insert(improvementCycles)
      .values({
        id: 'i1',
        userId: me,
        sessionId: 's1',
        cycleNumber: 1,
        feedbackIds: ['f1'],
        generatedPrompt: 'Fix the planner',
        status: 'completed',
        createdAt: 2,
      });
    const prior = await create('s1', 'p');
    await updateExecutionAnalysisCycle(me, prior.id, {
      status: 'completed',
      executionFindings: [{ title: 'Old', severity: 'low' }] as never,
    });

    const session = {
      id: 's1',
      project: 'proj',
      rootAgentId: 'a1',
      duration: { wallClock: 0, agentTime: 0, parallelismFactor: 1 },
      agents: [
        {
          id: 'a1',
          conversationId: 'a1',
          parentId: null,
          type: 'subagent',
          subagentType: null,
          model: 'claude-sonnet-4',
          depth: 1,
          durationMs: 0,
          messageCount: 0,
          toolCalls: [],
          children: [],
          skillInvocations: [],
          tokenUsage: {
            input: 0,
            output: 0,
            cacheCreation: 0,
            cacheRead: 0,
            total: 0,
          },
        },
      ],
    } as unknown as Session;
    const data = (await buildPromptData(me, 's1', session))!;

    expect(data.agentJsonlPaths.get('a1')).toBe('/recorded/a1.jsonl');
    expect(data.feedbackItems).toMatchObject([
      {
        category: 'missing_context',
        text: 'Read the spec',
        agentName: 'Planner',
      },
    ]);
    expect(data.improvementCycles).toMatchObject([
      {
        cycleNumber: 1,
        status: 'completed',
        generatedPrompt: 'Fix the planner',
      },
    ]);
    expect(data.priorExecutionAnalyses).toMatchObject([
      {
        cycleNumber: 1,
        status: 'completed',
        executionFindings: [{ title: 'Old', severity: 'low' }],
      },
    ]);
  });
});

describe("another user's analyses", () => {
  it('cannot be seen, read or deleted, and their session takes none', async () => {
    const cycle = await create('s1', 'p');
    const other = await createTestUser();

    expect(await listAnalysisCycles(other, 's1')).toEqual([]);
    expect(await getAnalysisCycleStatus(other, 's1', cycle.id)).toBeNull();
    expect(await deleteAnalysisCycle(other, 's1', cycle.id)).toBe(false);
    expect(await createAnalysisCycle(other, 's1', 'p')).toBeNull();
    expect(
      await buildPromptData(other, 's1', { agents: [] } as unknown as Session),
    ).toBeNull();
    await updateExecutionAnalysisCycle(other, cycle.id, { status: 'failed' });

    expect(await getAnalysisCycleStatus(me, 's1', cycle.id)).toBe('analyzing');
  });
});
