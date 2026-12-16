import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';

/** Asks the server to kill a running improvement; the cycle's final status follows. */
export const stopImprovements = ({
  sessionId,
  cycleId,
}: {
  sessionId: string;
  cycleId: string;
}): Promise<unknown> => {
  return api.patch(`/api/v2/sessions/${sessionId}/improvements`, {
    action: 'cancel',
    cycleId,
  });
};

type UseStopImprovementsOptions = {
  mutationConfig?: MutationConfig<typeof stopImprovements>;
};

export const useStopImprovements = ({
  mutationConfig,
}: UseStopImprovementsOptions = {}) => {
  return useMutation({
    ...mutationConfig,
    mutationFn: stopImprovements,
  });
};
