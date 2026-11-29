import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { SkillContextFileSummary } from '@/types/skills';
import { getSkillQueryOptions } from './get-skill';

export const uploadSkillDocument = ({
  skillId,
  sourceId,
  file,
}: {
  skillId: string;
  sourceId?: string;
  file: File;
}): Promise<SkillContextFileSummary> => {
  const body = new FormData();
  body.append('file', file);
  return api.post(`/api/v2/skills/${skillId}/attachments`, body, {
    params: { source: sourceId },
  });
};

type UseUploadSkillDocumentOptions = {
  mutationConfig?: MutationConfig<typeof uploadSkillDocument>;
};

export const useUploadSkillDocument = ({
  mutationConfig,
}: UseUploadSkillDocumentOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { skillId, sourceId }] = args;
      queryClient.invalidateQueries({
        queryKey: getSkillQueryOptions({ skillId, sourceId }).queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: uploadSkillDocument,
  });
};
