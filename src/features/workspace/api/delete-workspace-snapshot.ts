import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { WorkspaceSnapshot } from '@/types/workspace';
import { getWorkspaceSnapshotsQueryOptions } from './get-workspace-snapshots';

export const deleteWorkspaceSnapshot = ({
  sessionId,
  snapshotId,
}: {
  sessionId: string;
  snapshotId: string;
}): Promise<{ ok: true }> => {
  return api.delete(`/api/v2/workspaces/${sessionId}/${snapshotId}`);
};

type UseDeleteWorkspaceSnapshotOptions = {
  mutationConfig?: MutationConfig<typeof deleteWorkspaceSnapshot>;
};

/** Removes the layout from the menu at once; on failure reloads the list to bring it back. */
export const useDeleteWorkspaceSnapshot = ({
  mutationConfig,
}: UseDeleteWorkspaceSnapshotOptions = {}) => {
  const queryClient = useQueryClient();
  const { onError, ...restConfig } = mutationConfig || {};

  return useMutation({
    ...restConfig,
    onMutate: async ({ sessionId, snapshotId }) => {
      const key = getWorkspaceSnapshotsQueryOptions({ sessionId }).queryKey;
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<WorkspaceSnapshot[]>(key, (snapshots) =>
        snapshots?.filter((s) => s.id !== snapshotId),
      );
    },
    onError: (...args) => {
      const [, { sessionId }] = args;
      queryClient.invalidateQueries({
        queryKey: getWorkspaceSnapshotsQueryOptions({ sessionId }).queryKey,
      });
      onError?.(...args);
    },
    mutationFn: deleteWorkspaceSnapshot,
  });
};
