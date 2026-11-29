import { infiniteQueryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { ParsedMessage } from '@/lib/parser/jsonl-parser';

export type AgentMessagesPage = {
  messages: ParsedMessage[];
  total: number;
  hasMore: boolean;
  page: number;
};

export const MESSAGES_PAGE_SIZE = 50;

export const getAgentMessages = ({
  sessionId,
  agentId,
  page,
  limit = MESSAGES_PAGE_SIZE,
}: {
  sessionId: string;
  agentId: string;
  page: number;
  limit?: number;
}): Promise<AgentMessagesPage> => {
  return api.get(`/api/v2/sessions/${sessionId}/agent-messages`, {
    params: { agentId, page, limit },
  });
};

/** Pages of one agent's messages; a new `refreshToken` starts again from the first page. */
export const getAgentMessagesInfiniteQueryOptions = ({
  sessionId,
  agentId,
  refreshToken,
}: {
  sessionId: string;
  agentId: string;
  refreshToken?: number;
}) => {
  return infiniteQueryOptions({
    queryKey: ['agent-messages', sessionId, agentId, { refreshToken }],
    queryFn: ({ pageParam }) =>
      getAgentMessages({ sessionId, agentId, page: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length : undefined,
  });
};
