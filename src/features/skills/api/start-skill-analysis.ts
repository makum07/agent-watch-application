import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { SkillAnalysisCycle } from '@/types/skills';
import { getSkillAnalysisCyclesQueryOptions } from './get-skill-analysis-cycles';

/** Starts an analysis run; the server streams its progress over the WebSocket. */
export const startSkillAnalysis = ({
  skillId,
  sourceId,
  model,
  customPrompt,
}: {
  skillId: string;
  sourceId?: string;
  model: string;
  customPrompt?: string;
}): Promise<SkillAnalysisCycle> => {
  return api.post(
    `/api/v2/skills/${skillId}/analysis`,
    { model, ...(customPrompt ? { customPrompt } : {}) },
    { params: { source: sourceId } },
  );
};

type UseStartSkillAnalysisOptions = {
  mutationConfig?: MutationConfig<typeof startSkillAnalysis>;
};

export const useStartSkillAnalysis = ({
  mutationConfig,
}: UseStartSkillAnalysisOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [cycle, { skillId, sourceId }] = args;
      // Show the new cycle at once; the run's own events refresh it as it goes.
      queryClient.setQueryData<SkillAnalysisCycle[]>(
        getSkillAnalysisCyclesQueryOptions({ skillId, sourceId }).queryKey,
        (cycles = []) => [cycle, ...cycles],
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: startSkillAnalysis,
  });
};
