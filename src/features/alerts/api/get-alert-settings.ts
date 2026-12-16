import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';

// Threshold settings are stored as user preferences on the server.

export type AlertSettings = {
  costThreshold: number;
  durationHours: number;
  webhookUrl: string;
};

type Preferences = {
  alertCostThreshold?: number;
  alertDurationThresholdHours?: number;
  teamsWebhookUrl?: string;
};

export const getAlertSettings = async (): Promise<AlertSettings> => {
  const d = await api.get<Preferences>('/api/v2/preferences');
  return {
    costThreshold: d.alertCostThreshold ?? 5,
    durationHours: d.alertDurationThresholdHours ?? 0,
    webhookUrl: d.teamsWebhookUrl ?? '',
  };
};

export const getAlertSettingsQueryOptions = () => {
  return queryOptions({
    queryKey: ['alert-settings'],
    queryFn: getAlertSettings,
  });
};

type UseAlertSettingsOptions = {
  queryConfig?: QueryConfig<typeof getAlertSettingsQueryOptions>;
};

export const useAlertSettings = ({
  queryConfig,
}: UseAlertSettingsOptions = {}) => {
  return useQuery({
    ...getAlertSettingsQueryOptions(),
    ...queryConfig,
  });
};
