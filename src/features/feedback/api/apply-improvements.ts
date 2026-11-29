import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ImprovementCycle } from '@/types/feedback';
import { getImprovementCyclesQueryOptions } from './get-improvement-cycles';

/** Starts an improvement run that resumes the session with the (possibly edited) prompt. */
export const applyImprovements = ({
  sessionId,
  model,
  customPrompt,
  skipPermissions,
}: {
  sessionId: string;
  model: string;
  customPrompt?: string;
  skipPermissions?: boolean;
}): Promise<ImprovementCycle> => {
  return api.post(`/api/v2/sessions/${sessionId}/improvements`, {
    model,
    ...(customPrompt ? { customPrompt } : {}),
    ...(skipPermissions ? { skipPermissions: true } : {}),
  });
};

type UseApplyImprovementsOptions = {
  mutationConfig?: MutationConfig<typeof applyImprovements>;
};

export const useApplyImprovements = ({
  mutationConfig,
}: UseApplyImprovementsOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [cycle, { sessionId }] = args;
      queryClient.setQueryData<ImprovementCycle[]>(
        getImprovementCyclesQueryOptions({ sessionId }).queryKey,
        (cycles = []) => [cycle, ...cycles],
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: applyImprovements,
  });
};
