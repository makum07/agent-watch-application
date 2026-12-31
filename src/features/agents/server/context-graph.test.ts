import { beforeEach, describe, expect, it } from 'vitest';
import {
  fixtureOwner,
  insertAgent,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import {
  assignRounds,
  buildContextGraph,
  containsExcerpt,
} from './context-graph';

const MIN = 60_000;
const report =
  'The audit found three failing integration tests in the billing module and a flaky retry loop.';

beforeEach(async () => {
  await resetSessions();
  await insertSession('s1');
});

describe('assignRounds', () => {
  it('starts a new round when the gap after the previous agent ends exceeds five minutes', () => {
    const rounds = assignRounds([
      { id: 'a', start_time: 0, end_time: MIN, duration_ms: MIN },
      { id: 'b', start_time: 2 * MIN, end_time: 3 * MIN, duration_ms: MIN },
      { id: 'c', start_time: 10 * MIN, end_time: null, duration_ms: MIN },
      {
        id: 'never-started',
        start_time: null,
        end_time: null,
        duration_ms: null,
      },
    ]);
    expect(Object.fromEntries(rounds)).toEqual({ a: 1, b: 1, c: 2 });
  });
});

describe('containsExcerpt', () => {
  it('detects a verbatim 60-character excerpt, ignoring case', () => {
    expect(
      containsExcerpt(report, `Please fix this: ${report.toUpperCase()}`),
    ).toBe(true);
    expect(
      containsExcerpt(report, 'Write release notes for the billing module.'),
    ).toBe(false);
    expect(containsExcerpt('too short', 'too short')).toBe(false);
  });
});

describe('buildContextGraph', () => {
  it('links an agent whose prompt quotes an earlier agent response', async () => {
    await insertAgent({
      id: 'auditor',
      sessionId: 's1',
      response: report,
      startTime: 0,
      endTime: MIN,
    });
    await insertAgent({
      id: 'fixer',
      sessionId: 's1',
      prompt: `Fix these: ${report}`,
      startTime: 2 * MIN,
    });
    await insertAgent({
      id: 'root',
      sessionId: 's1',
      depth: 0,
      type: 'orchestrator',
    });

    const graph = await buildContextGraph(await fixtureOwner(), 's1');

    expect(graph).toEqual({
      auditor: { round: 1, delegatedBy: [], consumedBy: ['fixer'] },
      fixer: { round: 1, delegatedBy: ['auditor'], consumedBy: [] },
    });
    // Another user sees nothing of the session (ADR-0009).
    expect(await buildContextGraph(await createTestUser(), 's1')).toEqual({});
  });

  it('is empty for a session with no subagents', async () => {
    expect(await buildContextGraph(await fixtureOwner(), 's1')).toEqual({});
  });
});
