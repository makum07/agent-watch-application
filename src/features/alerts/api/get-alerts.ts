import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { ThresholdAlert } from '@/types/events';

export type AlertsPage = { alerts: ThresholdAlert[]; activeCount: number };

export const getAlerts = async ({
  limit,
}: {
  limit: number;
}): Promise<AlertsPage> => {
  const d = await api.get<{ alerts?: ThresholdAlert[]; activeCount?: number }>(
    '/api/v2/alerts',
    { params: { limit } },
  );
  return { alerts: d.alerts ?? [], activeCount: d.activeCount ?? 0 };
};

export const getAlertsQueryOptions = ({
  limit = 50,
}: { limit?: number } = {}) => {
  return queryOptions({
    queryKey: ['alerts', { limit }],
    queryFn: () => getAlerts({ limit }),
  });
};

type UseAlertsOptions = {
  limit?: number;
  queryConfig?: QueryConfig<typeof getAlertsQueryOptions>;
};

export const useAlerts = ({ limit, queryConfig }: UseAlertsOptions = {}) => {
  return useQuery({
    ...getAlertsQueryOptions({ limit }),
    ...queryConfig,
  });
};
