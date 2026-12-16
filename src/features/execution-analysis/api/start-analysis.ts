import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ExecutionAnalysisCycle } from '@/types/analytics';
import { getAnalysisCyclesQueryOptions } from './get-analysis-cycles';

/** Starts a new analysis run; the server streams its progress over the WebSocket. */
export const startAnalysis = ({
  sessionId,
  model,
  customPrompt,
}: {
  sessionId: string;
  model: string;
  customPrompt?: string;
}): Promise<ExecutionAnalysisCycle> => {
  return api.post(`/api/v2/sessions/${sessionId}/analysis`, {
    model,
    ...(customPrompt ? { customPrompt } : {}),
  });
};

type UseStartAnalysisOptions = {
  mutationConfig?: MutationConfig<typeof startAnalysis>;
};

export const useStartAnalysis = ({
  mutationConfig,
}: UseStartAnalysisOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [cycle, { sessionId }] = args;
      // Show the new cycle at once; the run's own events refresh it as it goes.
      queryClient.setQueryData<ExecutionAnalysisCycle[]>(
        getAnalysisCyclesQueryOptions({ sessionId }).queryKey,
        (cycles = []) => [cycle, ...cycles],
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: startAnalysis,
  });
};
