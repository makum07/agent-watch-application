import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { AgentContextEntry } from '../types/agent-context';

export type ContextGraph = Record<string, AgentContextEntry>;

/** Resolves to null when the server returns no graph. */
export const getContextGraph = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<ContextGraph | null> => {
  const data = await api.get<{ graph?: ContextGraph }>(
    `/api/v2/sessions/${sessionId}/context-graph`,
  );
  return data.graph ?? null;
};

export const getContextGraphQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['context-graph', sessionId],
    queryFn: () => getContextGraph({ sessionId }),
    // Computed once per session per page load, as the context tab always has.
    staleTime: Infinity,
  });
};

type UseContextGraphOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getContextGraphQueryOptions>;
};

export const useContextGraph = ({
  sessionId,
  queryConfig,
}: UseContextGraphOptions) => {
  return useQuery({
    ...getContextGraphQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
