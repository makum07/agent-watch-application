import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { WorkflowInfo } from '../server/workflow-parser';

export const getWorkflows = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<WorkflowInfo[]> => {
  const data = await api.get<{ workflows?: WorkflowInfo[] }>(
    `/api/v2/sessions/${sessionId}/workflow`,
  );
  return data.workflows ?? [];
};

export const getWorkflowsQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['workflows', sessionId],
    queryFn: () => getWorkflows({ sessionId }),
  });
};

type UseWorkflowsOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getWorkflowsQueryOptions>;
};

export const useWorkflows = ({
  sessionId,
  queryConfig,
}: UseWorkflowsOptions) => {
  return useQuery({
    ...getWorkflowsQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
