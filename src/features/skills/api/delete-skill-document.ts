import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ClientSkillDetailData } from '../types/skill-detail';
import { getSkillQueryOptions } from './get-skill';

export const deleteSkillDocument = ({
  skillId,
  fileId,
  sourceId,
}: {
  skillId: string;
  fileId: string;
  sourceId?: string;
}): Promise<{ ok: true }> => {
  return api.delete(`/api/v2/skills/${skillId}/attachments/${fileId}`, {
    params: { source: sourceId },
  });
};

type UseDeleteSkillDocumentOptions = {
  mutationConfig?: MutationConfig<typeof deleteSkillDocument>;
};

export const useDeleteSkillDocument = ({
  mutationConfig,
}: UseDeleteSkillDocumentOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { skillId, fileId, sourceId }] = args;
      queryClient.setQueryData<ClientSkillDetailData>(
        getSkillQueryOptions({ skillId, sourceId }).queryKey,
        (detail) =>
          detail && {
            ...detail,
            contextFiles: detail.contextFiles.filter((f) => f.id !== fileId),
          },
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteSkillDocument,
  });
};
