import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ExecutionAnalysisCycle } from '@/types/analytics';
import { getAnalysisCyclesQueryOptions } from './get-analysis-cycles';

export const deleteAnalysisCycle = ({
  sessionId,
  cycleId,
}: {
  sessionId: string;
  cycleId: string;
}): Promise<{ ok: true }> => {
  return api.delete(
    `/api/v2/sessions/${sessionId}/analysis?cycleId=${cycleId}`,
  );
};

type UseDeleteAnalysisCycleOptions = {
  mutationConfig?: MutationConfig<typeof deleteAnalysisCycle>;
};

export const useDeleteAnalysisCycle = ({
  mutationConfig,
}: UseDeleteAnalysisCycleOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { sessionId, cycleId }] = args;
      queryClient.setQueryData<ExecutionAnalysisCycle[]>(
        getAnalysisCyclesQueryOptions({ sessionId }).queryKey,
        (cycles = []) => cycles.filter((c) => c.id !== cycleId),
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteAnalysisCycle,
  });
};
