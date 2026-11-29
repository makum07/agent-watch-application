import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ProjectContextFileSummary } from '@/types/skills';
import { getProjectDocumentsQueryOptions } from './get-project-documents';

export const deleteProjectDocument = ({
  fileId,
  sourceId,
}: {
  project: string;
  fileId: string;
  sourceId?: string;
}): Promise<{ ok: true }> => {
  return api.delete(`/api/v2/projects/attachments/${fileId}`, {
    params: { source: sourceId },
  });
};

type UseDeleteProjectDocumentOptions = {
  mutationConfig?: MutationConfig<typeof deleteProjectDocument>;
};

export const useDeleteProjectDocument = ({
  mutationConfig,
}: UseDeleteProjectDocumentOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { project, fileId, sourceId }] = args;
      queryClient.setQueryData<ProjectContextFileSummary[]>(
        getProjectDocumentsQueryOptions({ project, sourceId }).queryKey,
        (files) => files?.filter((f) => f.id !== fileId),
      );
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteProjectDocument,
  });
};
