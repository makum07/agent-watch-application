import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';

/** Asks the server to stop a running cycle; its failed event (cancelled) follows. */
export const stopSkillAnalysis = ({
  skillId,
  cycleId,
  sourceId,
}: {
  skillId: string;
  cycleId: string;
  sourceId?: string;
}): Promise<{ ok: true }> => {
  return api.patch(
    `/api/v2/skills/${skillId}/analysis/${cycleId}`,
    { action: 'cancel' },
    { params: { source: sourceId } },
  );
};

type UseStopSkillAnalysisOptions = {
  mutationConfig?: MutationConfig<typeof stopSkillAnalysis>;
};

export const useStopSkillAnalysis = ({
  mutationConfig,
}: UseStopSkillAnalysisOptions = {}) => {
  return useMutation({
    ...mutationConfig,
    mutationFn: stopSkillAnalysis,
  });
};
