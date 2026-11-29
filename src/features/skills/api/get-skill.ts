import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ClientSkillDetailData } from '../types/skill-detail';

export const getSkill = ({
  skillId,
  sourceId,
}: {
  skillId: string;
  sourceId?: string;
}): Promise<ClientSkillDetailData> => {
  return api.get(`/api/v2/skills/${skillId}`, {
    params: { source: sourceId },
  });
};

export const getSkillQueryOptions = ({
  skillId,
  sourceId,
}: {
  skillId: string;
  sourceId?: string;
}) => {
  return queryOptions({
    queryKey: ['skill', sourceId ?? null, skillId],
    queryFn: () => getSkill({ skillId, sourceId }),
  });
};

type UseSkillOptions = {
  skillId: string;
  sourceId?: string;
  queryConfig?: QueryConfig<typeof getSkillQueryOptions>;
};

export const useSkill = ({
  skillId,
  sourceId,
  queryConfig,
}: UseSkillOptions) => {
  return useQuery({
    ...getSkillQueryOptions({ skillId, sourceId }),
    ...queryConfig,
  });
};
