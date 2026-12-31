import { beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from '@/lib/db/database';
import { insertSession, resetSessions } from '@/testing/session-fixtures';
import {
  createAnalysisCycle,
  deleteAnalysisCycle,
  getAnalysisCycleStatus,
  listAnalysisCycles,
} from './analysis-cycles';

beforeEach(async () => {
  getDatabase().prepare('DELETE FROM execution_analysis_cycles').run();
  await resetSessions();
  await insertSession('s1');
  await insertSession('s2');
});

describe('analysis cycles', () => {
  it('numbers new cycles per session and lists them newest first', async () => {
    const first = createAnalysisCycle(getDatabase(), 's1', 'prompt one');
    await new Promise((r) => setTimeout(r, 2));
    const second = createAnalysisCycle(getDatabase(), 's1', 'prompt two');
    createAnalysisCycle(getDatabase(), 's2', 'other session');

    expect(first).toMatchObject({
      sessionId: 's1',
      cycleNumber: 1,
      status: 'analyzing',
      analysisPrompt: 'prompt one',
    });
    expect(second.cycleNumber).toBe(2);
    expect(listAnalysisCycles(getDatabase(), 's1').map((c) => c.id)).toEqual([
      second.id,
      first.id,
    ]);
  });

  it('reports a cycle status, and null for another session’s cycle', () => {
    const cycle = createAnalysisCycle(getDatabase(), 's1', 'p');

    expect(getAnalysisCycleStatus(getDatabase(), 's1', cycle.id)).toBe(
      'analyzing',
    );
    expect(getAnalysisCycleStatus(getDatabase(), 's2', cycle.id)).toBeNull();
  });

  it('deletes only within the session', () => {
    const cycle = createAnalysisCycle(getDatabase(), 's1', 'p');

    expect(deleteAnalysisCycle(getDatabase(), 's2', cycle.id)).toBe(false);
    expect(deleteAnalysisCycle(getDatabase(), 's1', cycle.id)).toBe(true);
    expect(listAnalysisCycles(getDatabase(), 's1')).toEqual([]);
  });
});
