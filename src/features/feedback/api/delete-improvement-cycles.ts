import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ImprovementCycle } from '@/types/feedback';
import { getImprovementCyclesQueryOptions } from './get-improvement-cycles';

/** Deletes one cycle, or every rewound cycle when `cycleId` is 'rewound'. */
export const deleteImprovementCycles = ({
  sessionId,
  cycleId,
}: {
  sessionId: string;
  cycleId: string | 'rewound';
}): Promise<unknown> => {
  const query =
    cycleId === 'rewound' ? 'clearRewound=true' : `cycleId=${cycleId}`;
  return api.delete(`/api/v2/sessions/${sessionId}/improvements?${query}`);
};

type UseDeleteImprovementCyclesOptions = {
  mutationConfig?: MutationConfig<typeof deleteImprovementCycles>;
};

/** Removes the cycles at once; on failure reloads them to bring them back. */
export const useDeleteImprovementCycles = ({
  mutationConfig,
}: UseDeleteImprovementCyclesOptions = {}) => {
  const queryClient = useQueryClient();
  const { onError, ...restConfig } = mutationConfig || {};

  return useMutation({
    ...restConfig,
    onMutate: async ({ sessionId, cycleId }) => {
      const key = getImprovementCyclesQueryOptions({ sessionId }).queryKey;
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<ImprovementCycle[]>(key, (cycles) =>
        cycles?.filter((c) =>
          cycleId === 'rewound' ? c.status !== 'rewound' : c.id !== cycleId,
        ),
      );
    },
    onError: (...args) => {
      const [, { sessionId }] = args;
      queryClient.invalidateQueries({
        queryKey: getImprovementCyclesQueryOptions({ sessionId }).queryKey,
      });
      onError?.(...args);
    },
    mutationFn: deleteImprovementCycles,
  });
};
