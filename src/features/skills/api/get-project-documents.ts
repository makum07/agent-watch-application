import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ProjectContextFileSummary } from '@/types/skills';

export const getProjectDocuments = async ({
  project,
  sourceId,
}: {
  project: string;
  sourceId?: string;
}): Promise<ProjectContextFileSummary[]> => {
  const data = await api.get<{ files: ProjectContextFileSummary[] }>(
    '/api/v2/projects/attachments',
    { params: { project, source: sourceId } },
  );
  return data.files;
};

export const getProjectDocumentsQueryOptions = ({
  project,
  sourceId,
}: {
  project: string;
  sourceId?: string;
}) => {
  return queryOptions({
    queryKey: ['project-documents', sourceId ?? null, project],
    queryFn: () => getProjectDocuments({ project, sourceId }),
  });
};

type UseProjectDocumentsOptions = {
  project: string;
  sourceId?: string;
  queryConfig?: QueryConfig<typeof getProjectDocumentsQueryOptions>;
};

export const useProjectDocuments = ({
  project,
  sourceId,
  queryConfig,
}: UseProjectDocumentsOptions) => {
  return useQuery({
    ...getProjectDocumentsQueryOptions({ project, sourceId }),
    ...queryConfig,
  });
};
