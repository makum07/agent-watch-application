import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SkillExecution } from '@/types/skills';

export const SKILL_EXECUTIONS_PAGE_SIZE = 20;

export const getSkillExecutions = ({
  skillId,
  sourceId,
  page,
}: {
  skillId: string;
  sourceId?: string;
  page: number;
}): Promise<{ executions: SkillExecution[]; total: number }> => {
  return api.get(`/api/v2/skills/${skillId}/executions`, {
    params: {
      limit: SKILL_EXECUTIONS_PAGE_SIZE,
      offset: page * SKILL_EXECUTIONS_PAGE_SIZE,
      source: sourceId,
    },
  });
};

export const getSkillExecutionsQueryOptions = ({
  skillId,
  sourceId,
  page,
}: {
  skillId: string;
  sourceId?: string;
  page: number;
}) => {
  return queryOptions({
    queryKey: ['skill-executions', sourceId ?? null, skillId, page],
    queryFn: () => getSkillExecutions({ skillId, sourceId, page }),
  });
};

type UseSkillExecutionsOptions = {
  skillId: string;
  sourceId?: string;
  page: number;
  queryConfig?: QueryConfig<typeof getSkillExecutionsQueryOptions>;
};

export const useSkillExecutions = ({
  skillId,
  sourceId,
  page,
  queryConfig,
}: UseSkillExecutionsOptions) => {
  return useQuery({
    ...getSkillExecutionsQueryOptions({ skillId, sourceId, page }),
    ...queryConfig,
  });
};
