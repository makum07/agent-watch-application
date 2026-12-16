import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

/** The prompt a skill analysis would send, for review and editing before a run. */
export const getSkillAnalysisPrompt = async ({
  skillId,
  sourceId,
}: {
  skillId: string;
  sourceId?: string;
}): Promise<string> => {
  const data = await api.get<{ prompt: string }>(
    `/api/v2/skills/${skillId}/analysis`,
    { params: { preview: 1, source: sourceId } },
  );
  return data.prompt;
};

// Fetched on demand (queryClient.fetchQuery) from "Preview Prompt"; built fresh each time.
export const getSkillAnalysisPromptQueryOptions = ({
  skillId,
  sourceId,
}: {
  skillId: string;
  sourceId?: string;
}) => {
  return queryOptions({
    queryKey: ['skill-analysis-prompt', sourceId ?? null, skillId],
    queryFn: () => getSkillAnalysisPrompt({ skillId, sourceId }),
    staleTime: 0,
  });
};
