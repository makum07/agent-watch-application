import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { SkillAnalysisCycle } from '@/types/skills';
import { getSkillAnalysisCyclesQueryOptions } from './get-skill-analysis-cycles';

export const deleteSkillAnalysisCycle = ({
  skillId,
  cycleId,
  sourceId,
}: {
  skillId: string;
  cycleId: string;
  sourceId?: string;
}): Promise<{ ok: true }> => {
  return api.delete(`/api/v2/skills/${skillId}/analysis/${cycleId}`, {
    params: { source: sourceId },
  });
};

type UseDeleteSkillAnalysisCycleOptions = {
  mutationConfig?: MutationConfig<typeof deleteSkillAnalysisCycle>;
};

export const useDeleteSkillAnalysisCycle = ({
  mutationConfig,
}: UseDeleteSkillAnalysisCycleOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { skillId, cycleId, sourceId }] = args;
      queryClient.setQueryData<SkillAnalysisCycle[]>(
        getSkillAnalysisCyclesQueryOptions({ skillId, sourceId }).queryKey,
        (cycles) => cycles?.filter((c) => c.id !== cycleId),
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteSkillAnalysisCycle,
  });
};
