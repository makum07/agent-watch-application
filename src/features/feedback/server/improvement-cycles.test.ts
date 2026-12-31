import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { improvementCycles } from '@/lib/db/schema/feedback';
import {
  countCyclesToRewind,
  deleteImprovementCycle,
  deleteRewoundCycles,
  failImprovementCycle,
  finishImprovementCycle,
  getImprovementCycle,
  hasApplyingCycle,
  listImprovementCycles,
  markCyclesRewound,
  startImprovementCycle,
  type NewImprovementCycle,
} from './improvement-cycles';
import {
  fixtureOwner,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';

let me: string;
beforeEach(async () => {
  await getDb().delete(improvementCycles);
  await resetSessions();
  me = await fixtureOwner();
  await insertSession('s1');
  await insertSession('s2');
});

const input: NewImprovementCycle = {
  feedbackIds: ['f1', 'f2'],
  prompt: 'Fix the planner',
  snapshotSize: 1234,
  permissionMode: 'approve',
};

/** Starts a cycle and finishes it, so the next one may start. */
async function completedCycle(sessionId = 's1') {
  const cycle = await startImprovementCycle(me, sessionId, input);
  if (!cycle) throw new Error('cycle did not start');
  await finishImprovementCycle(me, cycle.id, {
    status: 'completed',
    response: 'done',
    fileChanges: [],
    streamEntries: [],
  });
  return cycle;
}

describe('improvement cycles', () => {
  it('starts a cycle in the applying state, in the API shape', async () => {
    const cycle = await startImprovementCycle(me, 's1', input);

    expect(cycle).toEqual({
      id: expect.any(String),
      sessionId: 's1',
      cycleNumber: 1,
      feedbackIds: ['f1', 'f2'],
      generatedPrompt: 'Fix the planner',
      claudeResponse: null,
      status: 'applying',
      createdAt: expect.any(String),
      completedAt: null,
      snapshotSize: 1234,
      fileChanges: null,
      streamEntries: null,
      permissionMode: 'approve',
    });
    expect(await hasApplyingCycle(me, 's1')).toBe(true);
    expect(await hasApplyingCycle(me, 's2')).toBe(false);
  });

  it('numbers cycles per session and lists them newest first', async () => {
    const first = await completedCycle('s1');
    await new Promise((r) => setTimeout(r, 2));
    const second = await completedCycle('s1');
    const other = await completedCycle('s2');

    expect([first.cycleNumber, second.cycleNumber, other.cycleNumber]).toEqual([
      1, 2, 1,
    ]);
    expect((await listImprovementCycles(me, 's1')).map((c) => c.id)).toEqual([
      second.id,
      first.id,
    ]);
  });

  it('refuses a second cycle while one is applying, even when both start at once', async () => {
    const started = await Promise.all([
      startImprovementCycle(me, 's1', input),
      startImprovementCycle(me, 's1', input),
      startImprovementCycle(me, 's1', input),
    ]);

    expect(started.filter(Boolean)).toHaveLength(1);
    expect(await listImprovementCycles(me, 's1')).toHaveLength(1);
  });

  it('stores the outcome, with file changes and stream entries as JSON and no NUL characters', async () => {
    const cycle = await startImprovementCycle(me, 's1', input);
    const change = {
      filePath: 'a.ts',
      type: 'modify' as const,
      additions: 1,
      deletions: 0,
      diff: '+x\u0000',
    };
    await finishImprovementCycle(me, cycle!.id, {
      status: 'completed',
      response: 'all\u0000 done',
      fileChanges: [change],
      streamEntries: [
        { id: 's-1', kind: 'text', timestamp: 1, text: 'hello\u0000' },
      ],
    });

    expect(await getImprovementCycle(me, 's1', cycle!.id)).toMatchObject({
      status: 'completed',
      claudeResponse: 'all done',
      completedAt: expect.any(String),
      fileChanges: [{ ...change, diff: '+x' }],
      streamEntries: [{ id: 's-1', kind: 'text', timestamp: 1, text: 'hello' }],
    });
    expect(await hasApplyingCycle(me, 's1')).toBe(false);
  });

  it('stores no file changes or stream entries as null', async () => {
    const cycle = await completedCycle();
    expect(await getImprovementCycle(me, 's1', cycle.id)).toMatchObject({
      fileChanges: null,
      streamEntries: null,
    });
  });

  it('records a failure', async () => {
    const cycle = await startImprovementCycle(me, 's1', input);
    await failImprovementCycle(me, cycle!.id, 'Error: boom');
    expect(await getImprovementCycle(me, 's1', cycle!.id)).toMatchObject({
      status: 'failed',
      claudeResponse: 'Error: boom',
    });
  });

  it('rewinds from a cycle on, counting only cycles not rewound yet', async () => {
    const one = await completedCycle();
    const two = await completedCycle();
    await completedCycle();

    expect(await countCyclesToRewind(me, 's1', two.cycleNumber)).toBe(2);
    await markCyclesRewound(me, 's1', two.cycleNumber);
    expect(await countCyclesToRewind(me, 's1', two.cycleNumber)).toBe(0);
    expect(await countCyclesToRewind(me, 's1', one.cycleNumber)).toBe(1);

    await deleteRewoundCycles(me, 's1');
    expect((await listImprovementCycles(me, 's1')).map((c) => c.id)).toEqual([
      one.id,
    ]);
  });

  it('finds and deletes a cycle only within its session', async () => {
    const cycle = await completedCycle('s1');

    expect(await getImprovementCycle(me, 's2', cycle.id)).toBeNull();
    expect(await deleteImprovementCycle(me, 's2', cycle.id)).toBe(false);
    expect(await deleteImprovementCycle(me, 's1', cycle.id)).toBe(true);
    expect(await listImprovementCycles(me, 's1')).toEqual([]);
  });
});

describe("another user's cycles", () => {
  it('cannot be seen, rewound or deleted, and their session starts none', async () => {
    const cycle = await completedCycle('s1');
    const other = await createTestUser();

    expect(await listImprovementCycles(other, 's1')).toEqual([]);
    expect(await getImprovementCycle(other, 's1', cycle.id)).toBeNull();
    expect(await countCyclesToRewind(other, 's1', 1)).toBe(0);
    await markCyclesRewound(other, 's1', 1);
    await deleteRewoundCycles(other, 's1');
    expect(await deleteImprovementCycle(other, 's1', cycle.id)).toBe(false);
    await failImprovementCycle(other, cycle.id, 'hijack');
    expect(await startImprovementCycle(other, 's1', input)).toBeNull();

    expect(await listImprovementCycles(me, 's1')).toMatchObject([
      { id: cycle.id, status: 'completed', claudeResponse: 'done' },
    ]);
  });
});
