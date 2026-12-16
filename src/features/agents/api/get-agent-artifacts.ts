import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ArtifactRow } from '../types/agent-artifact';

export const getAgentArtifacts = async ({
  sessionId,
  agentId,
}: {
  sessionId: string;
  agentId: string;
}): Promise<ArtifactRow[]> => {
  const d = await api.get<{ artifacts?: ArtifactRow[] }>(
    `/api/v2/sessions/${sessionId}/agents/${agentId}/artifacts`,
  );
  return d.artifacts ?? [];
};

export const getAgentArtifactsQueryOptions = ({
  sessionId,
  agentId,
}: {
  sessionId: string;
  agentId: string;
}) => {
  return queryOptions({
    queryKey: ['agent-artifacts', sessionId, agentId],
    queryFn: () => getAgentArtifacts({ sessionId, agentId }),
  });
};

type UseAgentArtifactsOptions = {
  sessionId: string;
  agentId: string;
  queryConfig?: QueryConfig<typeof getAgentArtifactsQueryOptions>;
};

export const useAgentArtifacts = ({
  sessionId,
  agentId,
  queryConfig,
}: UseAgentArtifactsOptions) => {
  return useQuery({
    ...getAgentArtifactsQueryOptions({ sessionId, agentId }),
    ...queryConfig,
  });
};
