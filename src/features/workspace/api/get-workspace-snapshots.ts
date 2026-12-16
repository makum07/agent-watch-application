import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { WorkspaceSnapshot } from '@/types/workspace';

/** The layouts the user saved by name for this session, newest first. */
export const getWorkspaceSnapshots = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<WorkspaceSnapshot[]> => {
  const data = await api.get<{ snapshots?: WorkspaceSnapshot[] }>(
    `/api/v2/workspaces/${sessionId}`,
  );
  return data.snapshots ?? [];
};

export const getWorkspaceSnapshotsQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['workspace-snapshots', sessionId],
    queryFn: () => getWorkspaceSnapshots({ sessionId }),
  });
};

type UseWorkspaceSnapshotsOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getWorkspaceSnapshotsQueryOptions>;
};

export const useWorkspaceSnapshots = ({
  sessionId,
  queryConfig,
}: UseWorkspaceSnapshotsOptions) => {
  return useQuery({
    ...getWorkspaceSnapshotsQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
