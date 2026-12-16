import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';

/** Asks the server to kill a running analysis; the run's failed/cancelled event follows. */
export const stopAnalysis = ({
  sessionId,
  cycleId,
}: {
  sessionId: string;
  cycleId: string;
}): Promise<{ ok: true; status: 'cancelling' }> => {
  return api.patch(`/api/v2/sessions/${sessionId}/analysis/${cycleId}`, {
    action: 'cancel',
  });
};

type UseStopAnalysisOptions = {
  mutationConfig?: MutationConfig<typeof stopAnalysis>;
};

export const useStopAnalysis = ({
  mutationConfig,
}: UseStopAnalysisOptions = {}) => {
  return useMutation({
    ...mutationConfig,
    mutationFn: stopAnalysis,
  });
};
