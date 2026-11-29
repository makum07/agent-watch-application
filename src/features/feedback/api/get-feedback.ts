import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { FeedbackItem } from '@/types/feedback';

export const getFeedback = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<FeedbackItem[]> => {
  const data = await api.get<{ items?: FeedbackItem[] }>(
    `/api/v2/sessions/${sessionId}/feedback`,
  );
  return data.items ?? [];
};

export const getFeedbackQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['feedback', sessionId],
    queryFn: () => getFeedback({ sessionId }),
  });
};

type UseFeedbackOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getFeedbackQueryOptions>;
};

export const useFeedback = ({ sessionId, queryConfig }: UseFeedbackOptions) => {
  return useQuery({
    ...getFeedbackQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
