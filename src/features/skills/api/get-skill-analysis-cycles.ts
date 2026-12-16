import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SkillAnalysisCycle } from '@/types/skills';

export const getSkillAnalysisCycles = async ({
  skillId,
  sourceId,
}: {
  skillId: string;
  sourceId?: string;
}): Promise<SkillAnalysisCycle[]> => {
  const data = await api.get<{ cycles: SkillAnalysisCycle[] }>(
    `/api/v2/skills/${skillId}/analysis`,
    { params: { source: sourceId } },
  );
  return data.cycles;
};

export const getSkillAnalysisCyclesQueryOptions = ({
  skillId,
  sourceId,
}: {
  skillId: string;
  sourceId?: string;
}) => {
  return queryOptions({
    queryKey: ['skill-analysis-cycles', sourceId ?? null, skillId],
    queryFn: () => getSkillAnalysisCycles({ skillId, sourceId }),
  });
};

type UseSkillAnalysisCyclesOptions = {
  skillId: string;
  sourceId?: string;
  queryConfig?: QueryConfig<typeof getSkillAnalysisCyclesQueryOptions>;
};

export const useSkillAnalysisCycles = ({
  skillId,
  sourceId,
  queryConfig,
}: UseSkillAnalysisCyclesOptions) => {
  return useQuery({
    ...getSkillAnalysisCyclesQueryOptions({ skillId, sourceId }),
    ...queryConfig,
  });
};
