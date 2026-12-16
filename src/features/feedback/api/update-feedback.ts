import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { FeedbackCategory, FeedbackItem } from '@/types/feedback';
import { getFeedbackQueryOptions } from './get-feedback';

export type FeedbackUpdate = { text?: string; category?: FeedbackCategory };

export const updateFeedback = ({
  sessionId,
  itemId,
  updates,
}: {
  sessionId: string;
  itemId: string;
  updates: FeedbackUpdate;
}): Promise<FeedbackItem> => {
  return api.patch(
    `/api/v2/sessions/${sessionId}/feedback?itemId=${itemId}`,
    updates,
  );
};

type UseUpdateFeedbackOptions = {
  mutationConfig?: MutationConfig<typeof updateFeedback>;
};

/** Shows the edit at once; on failure reloads the items to restore the server's version. */
export const useUpdateFeedback = ({
  mutationConfig,
}: UseUpdateFeedbackOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, onError, ...restConfig } = mutationConfig || {};

  return useMutation({
    ...restConfig,
    onMutate: async ({ sessionId, itemId, updates }) => {
      const key = getFeedbackQueryOptions({ sessionId }).queryKey;
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<FeedbackItem[]>(key, (items) =>
        items?.map((i) => (i.id === itemId ? { ...i, ...updates } : i)),
      );
    },
    onSuccess: (...args) => {
      const [updated, { sessionId, itemId }] = args;
      queryClient.setQueryData<FeedbackItem[]>(
        getFeedbackQueryOptions({ sessionId }).queryKey,
        (items) => items?.map((i) => (i.id === itemId ? updated : i)),
      );
      onSuccess?.(...args);
    },
    onError: (...args) => {
      const [, { sessionId }] = args;
      queryClient.invalidateQueries({
        queryKey: getFeedbackQueryOptions({ sessionId }).queryKey,
      });
      onError?.(...args);
    },
    mutationFn: updateFeedback,
  });
};
