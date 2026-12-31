import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { messageSearch } from '@/lib/db/schema/sessions';
import { addCustomSource } from '@/lib/sources';
import {
  fixtureOwner,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import type { Session } from '@/types/session';
import {
  buildPrefixQuery,
  getSessionHistory,
  listSessionHistory,
  recordSessionOpen,
  searchSessions,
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

async function indexMessage(sessionId: string, text: string) {
  await getDb()
    .insert(messageSearch)
    .values({ sessionId, role: 'user', ts: 0, text });
}

beforeAll(() => {
  // A second data source, with the id `wsl`.
  addCustomSource('WSL', '/nonexistent/wsl/.claude');
});

let me: string;
beforeEach(async () => {
  await resetSessions();
  me = await fixtureOwner();
});

/** Records an open by the fixture owner, who opens every session in these tests. */
async function open(s: Session, sourceId?: string) {
  const history = await recordSessionOpen(me, s, sourceId);
  if (!history) throw new Error(`${s.id} is another user's`);
  return history;
}

describe('recordSessionOpen', () => {
  it('creates a history row on first open, titled from the project when the session file is not found', async () => {
    const history = await open(session('s1'));

    expect(history).toMatchObject({
      sessionId: 's1',
      title: 'agent-watch — 2 agents',
      openCount: 1,
      totalTokens: 5000,
      estimatedCost: 0.42,
      isPinned: false,
    });
  });

  it('counts later opens and refreshes the stats', async () => {
    await open(session('s1'));
    const history = await open(session('s1', { totalTokens: 9000 }));

    expect(history.openCount).toBe(2);
    expect(history.totalTokens).toBe(9000);
  });

  it('counts two first opens at once as two opens', async () => {
    await Promise.all([open(session('s1')), open(session('s1'))]);

    expect((await getSessionHistory(me, 's1'))?.openCount).toBe(2);
  });

  it('keeps a title the user set', async () => {
    await open(session('s1'));
    await updateSessionHistory(me, 's1', { title: 'Release notes run' });

    expect((await open(session('s1'))).title).toBe('Release notes run');
  });
});

describe('updateSessionHistory', () => {
  it('sets pinned and favorite flags', async () => {
    await open(session('s1'));

    expect(
      await updateSessionHistory(me, 's1', {
        isPinned: true,
        isFavorite: true,
      }),
    ).toMatchObject({ isPinned: true, isFavorite: true });
    expect(await getSessionHistory(me, 's1')).toMatchObject({
      isPinned: true,
      isFavorite: true,
    });
  });

  it('strips NUL characters, which Postgres text cannot hold', async () => {
    await open(session('s1'));

    expect(
      (await updateSessionHistory(me, 's1', { notes: 'a\u0000b' }))?.notes,
    ).toBe('ab');
  });

  it('returns null for a session with no history', async () => {
    expect(
      await updateSessionHistory(me, 'missing', { isPinned: true }),
    ).toBeNull();
  });
});

describe('listSessionHistory', () => {
  it('lists pinned sessions first and filters by pinned', async () => {
    await open(session('older'));
    await open(session('newer'));
    await updateSessionHistory(me, 'older', { isPinned: true });

    expect((await listSessionHistory(me, {})).map((h) => h.sessionId)[0]).toBe(
      'older',
    );
    expect(
      (await listSessionHistory(me, { pinned: true })).map((h) => h.sessionId),
    ).toEqual(['older']);
    expect(
      (await listSessionHistory(me, { pinned: false })).map((h) => h.sessionId),
    ).toEqual(['newer']);
  });

  it('lists only the sessions of the requested source', async () => {
    await open(session('s1'));
    await open(session('s2'), 'wsl');

    expect(
      (await listSessionHistory(me, {}, 'wsl')).map((h) => h.sessionId),
    ).toEqual(['s2']);
    expect((await listSessionHistory(me, {})).map((h) => h.sessionId)).toEqual([
      's1',
    ]);
    // An unknown source id means the default source, as before.
    expect(
      (await listSessionHistory(me, {}, 'not-a-source')).map(
        (h) => h.sessionId,
      ),
    ).toEqual(['s1']);
  });
});

describe('buildPrefixQuery', () => {
  it('ANDs quoted words, with a prefix match on the last one', () => {
    expect(buildPrefixQuery('  release notes ')).toBe("'release' & 'notes':*");
    expect(buildPrefixQuery("O'Brien \\x")).toBe("'O''Brien' & '\\\\x':*");
    expect(buildPrefixQuery('   ')).toBeNull();
  });
});

describe('searchSessions', () => {
  beforeEach(async () => {
    await insertSession('s1');
    await open(session('s1'));
    await updateSessionHistory(me, 's1', {
      title: 'Release notes for billing',
    });
  });

  it('matches a title word by its prefix', async () => {
    const results = await searchSessions(me, 'notes bill');

    expect(results).toEqual([
      expect.objectContaining({
        sessionId: 's1',
        title: 'Release notes for billing',
        matchType: 'title',
        snippet: null,
      }),
    ]);
  });

  it('finds a session by a phrase from its messages, with a snippet around the match', async () => {
    await insertSession('s2');
    const words = Array.from({ length: 40 }, (_, i) => `word${i}`);
    words[20] = 'flakyretry';
    await indexMessage('s2', words.join(' '));

    const [result] = await searchSessions(me, 'flakyret');

    expect(result).toMatchObject({
      sessionId: 's2',
      matchType: 'content',
      project: 'proj',
    });
    expect(result.snippet).toMatch(/^….*flakyretry.*…$/);
    expect(result.snippet!.split(' ').length).toBeLessThanOrEqual(14);
  });

  it('lists a title match before a content match, once per session', async () => {
    await indexMessage('s1', 'billing came up again');
    await insertSession('s2');
    await indexMessage('s2', 'billing was slow');

    const results = await searchSessions(me, 'billing');

    expect(results.map((r) => [r.sessionId, r.matchType])).toEqual([
      ['s1', 'title'],
      ['s2', 'content'],
    ]);
  });

  it('limits the number of results', async () => {
    for (const id of ['s2', 's3', 's4']) {
      await insertSession(id);
      await indexMessage(id, 'billing');
    }

    expect(await searchSessions(me, 'billing', 2)).toHaveLength(2);
  });

  it('searches only the requested source', async () => {
    await insertSession('wsl-1', undefined, 'wsl');
    await indexMessage('wsl-1', 'billing');

    expect(
      (await searchSessions(me, 'billing')).map((r) => r.sessionId),
    ).not.toContain('wsl-1');
    expect(
      (await searchSessions(me, 'billing', 10, 'wsl')).map((r) => r.sessionId),
    ).toEqual(['wsl-1']);
  });

  it('ignores input with nothing searchable in it', async () => {
    for (const query of ['', '   ', '***', '& | !', "'''", '<->', '\\']) {
      expect(await searchSessions(me, query)).toEqual([]);
    }
    expect(
      (await searchSessions(me, '"billing"  (notes')).map((r) => r.sessionId),
    ).toEqual(['s1']);
  });
});

describe("another user's history", () => {
  it('is not listed, read, updated, reopened or found by search', async () => {
    await insertSession('s1');
    await open(session('s1'));
    await updateSessionHistory(me, 's1', {
      title: 'Release notes for billing',
    });
    await indexMessage('s1', 'billing came up again');
    const other = await createTestUser();

    expect(await listSessionHistory(other, {})).toEqual([]);
    expect(await getSessionHistory(other, 's1')).toBeNull();
    expect(
      await updateSessionHistory(other, 's1', { isPinned: true }),
    ).toBeNull();
    expect(await recordSessionOpen(other, session('s1'))).toBeNull();
    expect(await searchSessions(other, 'billing')).toEqual([]);

    expect(await getSessionHistory(me, 's1')).toMatchObject({
      openCount: 1,
      isPinned: false,
    });
    expect(
      (await searchSessions(me, 'billing')).map((r) => r.sessionId),
    ).toEqual(['s1']);
  });
});
