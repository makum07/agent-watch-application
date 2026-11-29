import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import { getSkillAnalysisCyclesQueryOptions } from './get-skill-analysis-cycles';

/** Applies a reviewed cycle's fix prompt (optionally edited) to the skill. */
export const approveSkillFix = ({
  skillId,
  cycleId,
  sourceId,
  model,
  fixPrompt,
}: {
  skillId: string;
  cycleId: string;
  sourceId?: string;
  model: string;
  fixPrompt?: string;
}): Promise<{ status: 'applying' }> => {
  return api.post(
    `/api/v2/skills/${skillId}/analysis/${cycleId}`,
    { model, ...(fixPrompt ? { fixPrompt } : {}) },
    { params: { source: sourceId } },
  );
};

type UseApproveSkillFixOptions = {
  mutationConfig?: MutationConfig<typeof approveSkillFix>;
};

export const useApproveSkillFix = ({
  mutationConfig,
}: UseApproveSkillFixOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { skillId, sourceId }] = args;
      queryClient.invalidateQueries({
        queryKey: getSkillAnalysisCyclesQueryOptions({ skillId, sourceId })
          .queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: approveSkillFix,
  });
};
