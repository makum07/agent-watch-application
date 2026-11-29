import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { FeedbackItem } from '@/types/feedback';
import { getFeedbackQueryOptions } from './get-feedback';

export const deleteFeedback = ({
  sessionId,
  itemId,
}: {
  sessionId: string;
  itemId: string;
}): Promise<{ ok: true }> => {
  return api.delete(`/api/v2/sessions/${sessionId}/feedback?itemId=${itemId}`);
};

type UseDeleteFeedbackOptions = {
  mutationConfig?: MutationConfig<typeof deleteFeedback>;
};

/** Removes the item at once; on failure reloads the items to bring it back. */
export const useDeleteFeedback = ({
  mutationConfig,
}: UseDeleteFeedbackOptions = {}) => {
  const queryClient = useQueryClient();
  const { onError, ...restConfig } = mutationConfig || {};

  return useMutation({
    ...restConfig,
    onMutate: async ({ sessionId, itemId }) => {
      const key = getFeedbackQueryOptions({ sessionId }).queryKey;
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<FeedbackItem[]>(key, (items) =>
        items?.filter((i) => i.id !== itemId),
      );
    },
    onError: (...args) => {
      const [, { sessionId }] = args;
      queryClient.invalidateQueries({
        queryKey: getFeedbackQueryOptions({ sessionId }).queryKey,
      });
      onError?.(...args);
    },
    mutationFn: deleteFeedback,
  });
};
