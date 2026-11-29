import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import { getAlertSettingsQueryOptions } from './get-alert-settings';

// The form holds raw input strings; a blank or unparsable number means 0 (disabled), as before.
const thresholdField = z.string().transform((value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
});

export const updateAlertSettingsInputSchema = z.object({
  costThreshold: thresholdField,
  durationHours: thresholdField,
  webhookUrl: z.string().trim(),
});

export type UpdateAlertSettingsFormValues = z.input<
  typeof updateAlertSettingsInputSchema
>;
export type UpdateAlertSettingsInput = z.output<
  typeof updateAlertSettingsInputSchema
>;

export const updateAlertSettings = async ({
  data,
}: {
  data: UpdateAlertSettingsInput;
}): Promise<void> => {
  await Promise.all([
    api.put('/api/v2/preferences/alertCostThreshold', {
      value: data.costThreshold,
    }),
    api.put('/api/v2/preferences/alertDurationThresholdHours', {
      value: data.durationHours,
    }),
    api.put('/api/v2/preferences/teamsWebhookUrl', { value: data.webhookUrl }),
  ]);
};

type UseUpdateAlertSettingsOptions = {
  mutationConfig?: MutationConfig<typeof updateAlertSettings>;
};

export const useUpdateAlertSettings = ({
  mutationConfig,
}: UseUpdateAlertSettingsOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({
        queryKey: getAlertSettingsQueryOptions().queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: updateAlertSettings,
  });
};
