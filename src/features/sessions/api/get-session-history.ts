import { queryOptions, useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SessionHistory } from '@/types/history';
import { activeSourceParams } from './active-source';

/** Resolves to null when the session has no history row yet. */
export const getSessionHistory = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<SessionHistory | null> => {
  try {
    return await api.get<SessionHistory>(`/api/v2/history/${sessionId}`, {
      params: activeSourceParams(),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};

export const getSessionHistoryQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['session-history', sessionId],
    queryFn: () => getSessionHistory({ sessionId }),
  });
};

type UseSessionHistoryOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getSessionHistoryQueryOptions>;
};

export const useSessionHistory = ({
  sessionId,
  queryConfig,
}: UseSessionHistoryOptions) => {
  return useQuery({
    ...getSessionHistoryQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
