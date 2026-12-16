import { describe, expect, it } from 'vitest';
import { useSessionStore } from '@/store/session-store';
import { db } from '@/testing/mocks/db';
import { renderApp, screen } from '@/testing/test-utils';
import type { SearchResult, Session } from '@/types/session';
import { AnalyticsDashboard } from './analytics-dashboard';
import { CrossAgentSearch } from './cross-agent-search';

function result(
  overrides: Partial<SearchResult> & { snippet: string },
): SearchResult {
  return {
    matchOffset: overrides.snippet.indexOf('billing'),
    agentId: 'a1',
    agentName: 'Test runner',
    agentType: 'subagent',
    agentSubtype: null,
    messageId: 'm1',
    messageIndex: 0,
    role: 'user',
    timestamp: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function loadSession() {
  useSessionStore.setState({
    session: { id: 's1', agents: [] } as unknown as Session,
    agentMap: new Map(),
  });
}

describe('cross-agent search', () => {
  it('searches after typing and filters by role', async () => {
    loadSession();
    db.searchResults = [
      result({
        messageId: 'm1',
        role: 'user',
        snippet: 'please check the billing module',
      }),
      result({
        messageId: 'm2',
        role: 'assistant',
        snippet: 'billing tests are failing',
      }),
    ];
    const { user } = renderApp(<CrossAgentSearch sessionId="s1" />);

    await user.type(
      screen.getByPlaceholderText('Search across all agents…'),
      'billing',
    );
    expect(await screen.findByText(/please check the/)).toBeInTheDocument();
    expect(screen.getByText(/tests are failing/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Assistant' }));
    expect(await screen.findByText(/tests are failing/)).toBeInTheDocument();
    expect(screen.queryByText(/please check the/)).not.toBeInTheDocument();
  });
});

describe('analytics dashboard', () => {
  it("shows the server's error when analytics can't be computed", async () => {
    loadSession();
    renderApp(<AnalyticsDashboard sessionId="s1" />);

    expect(await screen.findByText(/Session not found/)).toBeInTheDocument();
  });
});
