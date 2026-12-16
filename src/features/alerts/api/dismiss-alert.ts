import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { ThresholdAlert } from '@/types/events';

/** Dismisses an alert, and every other active alert for the same session and threshold. */
export const dismissAlert = ({
  alertId,
}: {
  alertId: string;
}): Promise<{ alert: ThresholdAlert }> => {
  return api.patch(`/api/v2/alerts/${alertId}`, { status: 'dismissed' });
};

type UseDismissAlertOptions = {
  mutationConfig?: MutationConfig<typeof dismissAlert>;
};

export const useDismissAlert = ({
  mutationConfig,
}: UseDismissAlertOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: dismissAlert,
  });
};
