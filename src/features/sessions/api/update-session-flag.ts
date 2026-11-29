import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { SessionHistory } from '@/types/history';
import { activeSourceParams } from './active-source';
import { getSessionHistoryQueryOptions } from './get-session-history';

export type SessionFlag = 'isPinned' | 'isFavorite';

/** Pins/unpins or favorites/unfavorites a session. */
export const updateSessionFlag = ({
  sessionId,
  flag,
  value,
}: {
  sessionId: string;
  flag: SessionFlag;
  value: boolean;
}): Promise<SessionHistory> => {
  const { source } = activeSourceParams();
  const url = `/api/v2/history/${sessionId}${source ? `?source=${source}` : ''}`;
  return api.put(url, { [flag]: value });
};

type UseUpdateSessionFlagOptions = {
  mutationConfig?: MutationConfig<typeof updateSessionFlag>;
};

export const useUpdateSessionFlag = ({
  mutationConfig,
}: UseUpdateSessionFlagOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { sessionId }] = args;
      queryClient.invalidateQueries({
        queryKey: getSessionHistoryQueryOptions({ sessionId }).queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: updateSessionFlag,
  });
};
