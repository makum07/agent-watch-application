import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import { getImprovementCyclesQueryOptions } from './get-improvement-cycles';

/** Restores the files to before this cycle; it and later cycles become 'rewound'. */
export const rewindImprovement = ({
  sessionId,
  cycleId,
}: {
  sessionId: string;
  cycleId: string;
}): Promise<unknown> => {
  return api.post(
    `/api/v2/sessions/${sessionId}/improvements?rewind=${cycleId}`,
    {},
  );
};

type UseRewindImprovementOptions = {
  mutationConfig?: MutationConfig<typeof rewindImprovement>;
};

export const useRewindImprovement = ({
  mutationConfig,
}: UseRewindImprovementOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: async (...args) => {
      const [, { sessionId }] = args;
      await queryClient.invalidateQueries({
        queryKey: getImprovementCyclesQueryOptions({ sessionId }).queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: rewindImprovement,
  });
};
