import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ExecutionAnalysisCycle } from '@/types/analytics';

export const getAnalysisCycles = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<ExecutionAnalysisCycle[]> => {
  const data = await api.get<{ cycles: ExecutionAnalysisCycle[] }>(
    `/api/v2/sessions/${sessionId}/analysis`,
  );
  return data.cycles;
};

export const getAnalysisCyclesQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['analysis-cycles', sessionId],
    queryFn: () => getAnalysisCycles({ sessionId }),
  });
};

type UseAnalysisCyclesOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getAnalysisCyclesQueryOptions>;
};

export const useAnalysisCycles = ({
  sessionId,
  queryConfig,
}: UseAnalysisCyclesOptions) => {
  return useQuery({
    ...getAnalysisCyclesQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
