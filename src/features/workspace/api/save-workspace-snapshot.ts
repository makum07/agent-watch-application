import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { WorkspaceSnapshot } from '@/types/workspace';
import { getWorkspaceSnapshotsQueryOptions } from './get-workspace-snapshots';

/** Saves a layout: the session's single auto-save, or a named one. */
export const saveWorkspaceSnapshot = ({
  snapshot,
}: {
  snapshot: WorkspaceSnapshot;
}): Promise<WorkspaceSnapshot> => {
  return api.post(`/api/v2/workspaces/${snapshot.sessionId}`, snapshot);
};

type UseSaveWorkspaceSnapshotOptions = {
  mutationConfig?: MutationConfig<typeof saveWorkspaceSnapshot>;
};

export const useSaveWorkspaceSnapshot = ({
  mutationConfig,
}: UseSaveWorkspaceSnapshotOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [saved] = args;
      if (!saved.isAutoSave) {
        queryClient.setQueryData<WorkspaceSnapshot[]>(
          getWorkspaceSnapshotsQueryOptions({ sessionId: saved.sessionId })
            .queryKey,
          (snapshots = []) => [saved, ...snapshots],
        );
      }
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: saveWorkspaceSnapshot,
  });
};
