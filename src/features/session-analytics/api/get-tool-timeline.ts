import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ToolTimelineEntry } from '@/types/analytics';

/** An agent's tool calls in order; an HTTP error resolves to an empty timeline. */
export const getToolTimeline = async ({
  sessionId,
  agentId,
}: {
  sessionId: string;
  agentId: string;
}): Promise<ToolTimelineEntry[]> => {
  return api
    .get<ToolTimelineEntry[]>(
      `/api/v2/sessions/${sessionId}/agents/${agentId}/tool-timeline`,
    )
    .catch(() => []);
};

export const getToolTimelineQueryOptions = ({
  sessionId,
  agentId,
}: {
  sessionId: string;
  agentId: string;
}) => {
  return queryOptions({
    queryKey: ['tool-timeline', sessionId, agentId],
    queryFn: () => getToolTimeline({ sessionId, agentId }),
  });
};

type UseToolTimelineOptions = {
  sessionId: string;
  agentId: string;
  queryConfig?: QueryConfig<typeof getToolTimelineQueryOptions>;
};

export const useToolTimeline = ({
  sessionId,
  agentId,
  queryConfig,
}: UseToolTimelineOptions) => {
  return useQuery({
    ...getToolTimelineQueryOptions({ sessionId, agentId }),
    ...queryConfig,
  });
};
