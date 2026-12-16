import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

/** The prompt an analysis of this session would send, for preview and editing. */
export const getAnalysisPrompt = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<string> => {
  const data = await api.get<{ prompt: string }>(
    `/api/v2/sessions/${sessionId}/analysis`,
    { params: { preview: 1 } },
  );
  return data.prompt;
};

// Fetched on demand (queryClient.fetchQuery) when the preview is opened; built fresh each time.
export const getAnalysisPromptQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['analysis-prompt', sessionId],
    queryFn: () => getAnalysisPrompt({ sessionId }),
    staleTime: 0,
  });
};
