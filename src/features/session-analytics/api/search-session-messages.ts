import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SearchResult } from '@/types/session';

export type SessionSearchFilters = {
  roles: string[];
  agentTypes: string[];
};

/** Searches every agent's messages in a session. */
export const searchSessionMessages = async ({
  sessionId,
  query,
  filters,
}: {
  sessionId: string;
  query: string;
  filters: SessionSearchFilters;
}): Promise<{ results: SearchResult[]; total: number }> => {
  const data = await api.get<{ results?: SearchResult[]; total?: number }>(
    `/api/v2/sessions/${sessionId}/search`,
    {
      params: {
        q: query,
        limit: 100,
        roles: filters.roles,
        agentTypes: filters.agentTypes,
      },
    },
  );
  return { results: data.results ?? [], total: data.total ?? 0 };
};

export const searchSessionMessagesQueryOptions = (args: {
  sessionId: string;
  query: string;
  filters: SessionSearchFilters;
}) => {
  return queryOptions({
    queryKey: [
      'session-message-search',
      args.sessionId,
      { query: args.query, ...args.filters },
    ],
    queryFn: () => searchSessionMessages(args),
  });
};

type UseSearchSessionMessagesOptions = {
  sessionId: string;
  query: string;
  filters: SessionSearchFilters;
  queryConfig?: QueryConfig<typeof searchSessionMessagesQueryOptions>;
};

export const useSearchSessionMessages = ({
  queryConfig,
  ...args
}: UseSearchSessionMessagesOptions) => {
  return useQuery({
    ...searchSessionMessagesQueryOptions(args),
    ...queryConfig,
  });
};
