import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import {
  FEEDBACK_CATEGORIES,
  type FeedbackCategory,
  type FeedbackItem,
} from '@/types/feedback';
import { getFeedbackQueryOptions } from './get-feedback';

const categories = FEEDBACK_CATEGORIES.map((c) => c.value) as [
  FeedbackCategory,
  ...FeedbackCategory[],
];

export const createFeedbackInputSchema = z.object({
  agentId: z.string().min(1),
  agentName: z.string().nullable(),
  category: z.enum(categories),
  text: z.string().trim().min(1, 'Required'),
  messageId: z.string().optional(),
  artifactId: z.string().optional(),
});

export type CreateFeedbackInput = z.infer<typeof createFeedbackInputSchema>;

export const createFeedback = ({
  sessionId,
  data,
}: {
  sessionId: string;
  data: CreateFeedbackInput;
}): Promise<FeedbackItem> => {
  return api.post(`/api/v2/sessions/${sessionId}/feedback`, data);
};

type UseCreateFeedbackOptions = {
  mutationConfig?: MutationConfig<typeof createFeedback>;
};

export const useCreateFeedback = ({
  mutationConfig,
}: UseCreateFeedbackOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [item, { sessionId }] = args;
      queryClient.setQueryData<FeedbackItem[]>(
        getFeedbackQueryOptions({ sessionId }).queryKey,
        (items = []) => [...items, item],
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: createFeedback,
  });
};
