import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SkillSummary } from '@/types/skills';

export const getSkills = async ({
  sourceId,
}: {
  sourceId?: string;
}): Promise<SkillSummary[]> => {
  const data = await api.get<{ skills: SkillSummary[] }>('/api/v2/skills', {
    params: { source: sourceId },
  });
  return data.skills;
};

export const getSkillsQueryOptions = ({ sourceId }: { sourceId?: string }) => {
  return queryOptions({
    queryKey: ['skills', sourceId ?? null],
    queryFn: () => getSkills({ sourceId }),
  });
};

type UseSkillsOptions = {
  sourceId?: string;
  queryConfig?: QueryConfig<typeof getSkillsQueryOptions>;
};

export const useSkills = ({ sourceId, queryConfig }: UseSkillsOptions) => {
  return useQuery({
    ...getSkillsQueryOptions({ sourceId }),
    ...queryConfig,
  });
};
