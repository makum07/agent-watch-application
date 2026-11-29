import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SessionArtifactRow } from '../types/session-artifact';

export const getSessionArtifacts = async ({
  sessionId,
}: {
  sessionId: string;
}): Promise<SessionArtifactRow[]> => {
  const d = await api.get<{ artifacts?: SessionArtifactRow[] }>(
    `/api/v2/sessions/${sessionId}/artifacts`,
  );
  return d.artifacts ?? [];
};

/** A new `refreshToken` (the workspace's refresh button) loads the list again. */
export const getSessionArtifactsQueryOptions = ({
  sessionId,
  refreshToken,
}: {
  sessionId: string;
  refreshToken?: number;
}) => {
  return queryOptions({
    queryKey: ['session-artifacts', sessionId, { refreshToken }],
    queryFn: () => getSessionArtifacts({ sessionId }),
  });
};

type UseSessionArtifactsOptions = {
  sessionId: string;
  refreshToken?: number;
  queryConfig?: QueryConfig<typeof getSessionArtifactsQueryOptions>;
};

export const useSessionArtifacts = ({
  sessionId,
  refreshToken,
  queryConfig,
}: UseSessionArtifactsOptions) => {
  return useQuery({
    ...getSessionArtifactsQueryOptions({ sessionId, refreshToken }),
    ...queryConfig,
  });
};
