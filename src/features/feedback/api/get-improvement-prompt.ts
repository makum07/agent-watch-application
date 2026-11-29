import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

/** The prompt an improvement run would send for this session's feedback, for review and editing. */
export const getImprovementPrompt = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<string> => {
  const data = await api.get<{ prompt: string }>(
    `/api/v2/sessions/${sessionId}/improvements/preview`,
  );
  return data.prompt;
};

// Fetched on demand (queryClient.fetchQuery) when the apply flow starts; built fresh each time.
export const getImprovementPromptQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['improvement-prompt', sessionId],
    queryFn: () => getImprovementPrompt({ sessionId }),
    staleTime: 0,
  });
};
