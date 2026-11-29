import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ViewedContextFile } from '../types/skill-detail';

/** A project document's content as the analysis prompt sees it. */
export const getProjectDocument = ({
  fileId,
  sourceId,
}: {
  fileId: string;
  sourceId?: string;
}): Promise<ViewedContextFile> => {
  return api.get(`/api/v2/projects/attachments/${fileId}`, {
    params: { source: sourceId },
  });
};

export const getProjectDocumentQueryOptions = ({
  fileId,
  sourceId,
}: {
  fileId: string;
  sourceId?: string;
}) => {
  return queryOptions({
    queryKey: ['project-document', sourceId ?? null, fileId],
    queryFn: () => getProjectDocument({ fileId, sourceId }),
  });
};

type UseProjectDocumentOptions = {
  fileId: string;
  sourceId?: string;
  queryConfig?: QueryConfig<typeof getProjectDocumentQueryOptions>;
};

export const useProjectDocument = ({
  fileId,
  sourceId,
  queryConfig,
}: UseProjectDocumentOptions) => {
  return useQuery({
    ...getProjectDocumentQueryOptions({ fileId, sourceId }),
    ...queryConfig,
  });
};
