import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ExecutionFacts } from '@/types/analytics';

export const getSessionAnalytics = ({
  sessionId,
}: {
  sessionId: string;
}): Promise<ExecutionFacts> => {
  return api.get(`/api/v2/sessions/${sessionId}/analytics`);
};

export const getSessionAnalyticsQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['session-analytics', sessionId],
    queryFn: () => getSessionAnalytics({ sessionId }),
  });
};

type UseSessionAnalyticsOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getSessionAnalyticsQueryOptions>;
};

export const useSessionAnalytics = ({
  sessionId,
  queryConfig,
}: UseSessionAnalyticsOptions) => {
  return useQuery({
    ...getSessionAnalyticsQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
