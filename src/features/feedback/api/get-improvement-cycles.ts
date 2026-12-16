import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ImprovementCycle } from '@/types/feedback';

export const getImprovementCycles = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<ImprovementCycle[]> => {
  const data = await api.get<{ cycles?: ImprovementCycle[] }>(
    `/api/v2/sessions/${sessionId}/improvements`,
  );
  return data.cycles ?? [];
};

export const getImprovementCyclesQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['improvement-cycles', sessionId],
    queryFn: () => getImprovementCycles({ sessionId }),
  });
};

type UseImprovementCyclesOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getImprovementCyclesQueryOptions>;
};

export const useImprovementCycles = ({
  sessionId,
  queryConfig,
}: UseImprovementCyclesOptions) => {
  return useQuery({
    ...getImprovementCyclesQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
