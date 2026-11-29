import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { buildMessages, db } from '@/testing/mocks/db';
import { server } from '@/testing/mocks/server';
import { act, renderHook, TestProviders, waitFor } from '@/testing/test-utils';
import { useAgentMessages } from './use-agent-messages';

function renderMessages(refreshToken = 0) {
  return renderHook(({ token }) => useAgentMessages('s1', 'a1', token), {
    wrapper: TestProviders,
    initialProps: { token: refreshToken },
  });
}

describe('useAgentMessages', () => {
  it('loads the first page, then more on request until none remain', async () => {
    db.agentMessages.a1 = buildMessages(120);
    const { result } = renderMessages();

    expect(result.current.hasMore).toBe(true);
    await waitFor(() => expect(result.current.messages).toHaveLength(50));
    expect(result.current.total).toBe(120);

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.messages).toHaveLength(100));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.messages).toHaveLength(120));

    expect(result.current.hasMore).toBe(false);
    expect(result.current.messages.at(-1)?.id).toBe('m-120');
  });

  it('starts again from the first page when the refresh token changes', async () => {
    db.agentMessages.a1 = buildMessages(60);
    const { result, rerender } = renderMessages();
    await waitFor(() => expect(result.current.messages).toHaveLength(50));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.messages).toHaveLength(60));

    db.agentMessages.a1 = buildMessages(70);
    rerender({ token: 1 });

    await waitFor(() => expect(result.current.total).toBe(70));
    expect(result.current.messages).toHaveLength(50);
  });

  it('stops offering more after a failed load', async () => {
    server.use(
      http.get('*/api/v2/sessions/:id/agent-messages', () =>
        HttpResponse.json({ error: 'boom' }, { status: 500 }),
      ),
    );
    const { result } = renderMessages();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasMore).toBe(false);
    expect(result.current.messages).toEqual([]);
  });
});
