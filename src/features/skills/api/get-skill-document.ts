import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ViewedContextFile } from '../types/skill-detail';

/** A skill document's content as the analysis prompt sees it. */
export const getSkillDocument = ({
  skillId,
  fileId,
  sourceId,
}: {
  skillId: string;
  fileId: string;
  sourceId?: string;
}): Promise<ViewedContextFile> => {
  return api.get(`/api/v2/skills/${skillId}/attachments/${fileId}`, {
    params: { source: sourceId },
  });
};

export const getSkillDocumentQueryOptions = ({
  skillId,
  fileId,
  sourceId,
}: {
  skillId: string;
  fileId: string;
  sourceId?: string;
}) => {
  return queryOptions({
    queryKey: ['skill-document', sourceId ?? null, skillId, fileId],
    queryFn: () => getSkillDocument({ skillId, fileId, sourceId }),
  });
};

type UseSkillDocumentOptions = {
  skillId: string;
  fileId: string;
  sourceId?: string;
  queryConfig?: QueryConfig<typeof getSkillDocumentQueryOptions>;
};

export const useSkillDocument = ({
  skillId,
  fileId,
  sourceId,
  queryConfig,
}: UseSkillDocumentOptions) => {
  return useQuery({
    ...getSkillDocumentQueryOptions({ skillId, fileId, sourceId }),
    ...queryConfig,
  });
};
