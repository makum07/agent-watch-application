import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ProjectContextFileSummary } from '@/types/skills';
import { getProjectDocumentsQueryOptions } from './get-project-documents';

export const uploadProjectDocument = ({
  project,
  sourceId,
  file,
}: {
  project: string;
  sourceId?: string;
  file: File;
}): Promise<ProjectContextFileSummary> => {
  const body = new FormData();
  body.append('project', project);
  body.append('file', file);
  return api.post('/api/v2/projects/attachments', body, {
    params: { source: sourceId },
  });
};

type UseUploadProjectDocumentOptions = {
  mutationConfig?: MutationConfig<typeof uploadProjectDocument>;
};

export const useUploadProjectDocument = ({
  mutationConfig,
}: UseUploadProjectDocumentOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { project, sourceId }] = args;
      queryClient.invalidateQueries({
        queryKey: getProjectDocumentsQueryOptions({ project, sourceId })
          .queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: uploadProjectDocument,
  });
};
