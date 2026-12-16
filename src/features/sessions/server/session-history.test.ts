import { beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from '@/lib/db/database';
import type { Session } from '@/types/session';
import {
  getSessionHistory,
  listSessionHistory,
  recordSessionOpen,
  updateSessionHistory,
} from './session-history';

function session(id: string, overrides: Partial<Session> = {}): Session {
  return {
    id,
    project: '/home/bob/agent-watch',
    created: '2026-01-01T00:00:00.000Z',
    lastModified: '2026-01-01T01:00:00.000Z',
    status: 'completed',
    totalMessages: 10,
    totalTokens: 5000,
    totalAgents: 2,
    totalToolCalls: 12,
    primaryModel: 'claude-sonnet-5',
    duration: { wallClock: 60_000, agentTime: 90_000, parallelismFactor: 1.5 },
    estimatedCost: { total: 0.42, byModel: {} },
    agents: [],
    rootAgentId: id,
    ...overrides,
  };
}

beforeEach(() => {
  getDatabase().prepare('DELETE FROM session_history').run();
});

describe('recordSessionOpen', () => {
  it('creates a history row on first open, titled from the project when the session file is not found', () => {
    const history = recordSessionOpen(session('s1'));

    expect(history).toMatchObject({
      sessionId: 's1',
      title: 'agent-watch — 2 agents',
      openCount: 1,
      totalTokens: 5000,
      estimatedCost: 0.42,
      isPinned: false,
    });
  });

  it('counts later opens and refreshes the stats', () => {
    recordSessionOpen(session('s1'));
    const history = recordSessionOpen(session('s1', { totalTokens: 9000 }));

    expect(history.openCount).toBe(2);
    expect(history.totalTokens).toBe(9000);
  });

  it('keeps a title the user set', () => {
    recordSessionOpen(session('s1'));
    updateSessionHistory('s1', { title: 'Release notes run' });

    expect(recordSessionOpen(session('s1')).title).toBe('Release notes run');
  });
});

describe('updateSessionHistory', () => {
  it('sets pinned and favorite flags', () => {
    recordSessionOpen(session('s1'));

    expect(
      updateSessionHistory('s1', { isPinned: true, isFavorite: true }),
    ).toMatchObject({ isPinned: true, isFavorite: true });
    expect(getSessionHistory('s1')).toMatchObject({
      isPinned: true,
      isFavorite: true,
    });
  });

  it('returns null for a session with no history', () => {
    expect(updateSessionHistory('missing', { isPinned: true })).toBeNull();
  });
});

describe('listSessionHistory', () => {
  it('lists pinned sessions first and filters by pinned', () => {
    recordSessionOpen(session('older'));
    recordSessionOpen(session('newer'));
    updateSessionHistory('older', { isPinned: true });

    expect(listSessionHistory({}).map((h) => h.sessionId)[0]).toBe('older');
    expect(
      listSessionHistory({ pinned: true }).map((h) => h.sessionId),
    ).toEqual(['older']);
    expect(
      listSessionHistory({ pinned: false }).map((h) => h.sessionId),
    ).toEqual(['newer']);
  });
});
