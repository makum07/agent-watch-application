import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SessionSearchResult } from '@/types/history';

export const searchSessions = async ({
  query,
  limit,
}: {
  query: string;
  limit: number;
}): Promise<SessionSearchResult[]> => {
  const data = await api.get<{ sessions?: SessionSearchResult[] }>(
    '/api/v2/history',
    { params: { q: query, limit } },
  );
  return data.sessions || [];
};

export const searchSessionsQueryOptions = ({
  query,
  limit = 10,
}: {
  query: string;
  limit?: number;
}) => {
  return queryOptions({
    queryKey: ['session-search', { query, limit }],
    queryFn: () => searchSessions({ query, limit }),
  });
};

type UseSearchSessionsOptions = {
  query: string;
  limit?: number;
  queryConfig?: QueryConfig<typeof searchSessionsQueryOptions>;
};

export const useSearchSessions = ({
  query,
  limit,
  queryConfig,
}: UseSearchSessionsOptions) => {
  return useQuery({
    ...searchSessionsQueryOptions({ query, limit }),
    ...queryConfig,
  });
};
