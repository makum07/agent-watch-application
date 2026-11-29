import { api, ApiError } from '@/lib/api-client';
import type { WorkspaceSnapshot } from '@/types/workspace';

/** The session's auto-saved layout, or null when there is none yet. */
export const getLatestWorkspaceSnapshot = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<WorkspaceSnapshot | null> => {
  try {
    return await api.get<WorkspaceSnapshot>(
      `/api/v2/workspaces/${sessionId}/latest`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};
