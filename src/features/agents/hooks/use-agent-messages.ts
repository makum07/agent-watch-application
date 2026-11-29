'use client';

import { useCallback, useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getAgentMessagesInfiniteQueryOptions } from '../api/get-agent-messages';

/** One agent's messages, loaded a page at a time; shared by the conversation and tools tabs. */
export function useAgentMessages(
  sessionId: string,
  agentId: string,
  refreshToken?: number,
) {
  const query = useInfiniteQuery({
    ...getAgentMessagesInfiniteQueryOptions({
      sessionId,
      agentId,
      refreshToken,
    }),
    enabled: !!sessionId && !!agentId,
  });

  const messages = useMemo(
    () => query.data?.pages.flatMap((page) => page.messages) ?? [],
    [query.data],
  );
  const total = query.data?.pages.at(-1)?.total ?? 0;
  // Assume more until the first page says otherwise; stop offering more after a failed load.
  const hasMore = query.isError ? false : query.data ? query.hasNextPage : true;
  const isLoading = query.isFetching;

  const { fetchNextPage } = query;
  const loadMore = useCallback(() => {
    if (isLoading || !hasMore) return;
    fetchNextPage();
  }, [isLoading, hasMore, fetchNextPage]);

  return { messages, loadMore, hasMore, isLoading, total };
}
