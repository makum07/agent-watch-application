import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { Session } from '@/types/session';

/** The whole session (agents included) that the workspace opens. */
export const getSession = ({
  sessionId,
}: {
  sessionId: string;
}): Promise<Session> => {
  return api.get(`/api/v2/sessions/${sessionId}`);
};

export const getSessionQueryOptions = ({
  sessionId,
}: {
  sessionId: string;
}) => {
  return queryOptions({
    queryKey: ['session', sessionId],
    queryFn: () => getSession({ sessionId }),
  });
};

type UseSessionQueryOptions = {
  sessionId: string;
  queryConfig?: QueryConfig<typeof getSessionQueryOptions>;
};

export const useSessionQuery = ({
  sessionId,
  queryConfig,
}: UseSessionQueryOptions) => {
  return useQuery({
    ...getSessionQueryOptions({ sessionId }),
    ...queryConfig,
  });
};
