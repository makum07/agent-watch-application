import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { SourceStatus } from '../types/source-status';

export const getSources = async (): Promise<SourceStatus[]> => {
  const { sources } = await api.get<{ sources?: SourceStatus[] }>(
    '/api/v2/sources',
  );
  return sources ?? [];
};

export const getSourcesQueryOptions = () => {
  return queryOptions({
    queryKey: ['sources'],
    queryFn: getSources,
  });
};

type UseSourcesOptions = {
  queryConfig?: QueryConfig<typeof getSourcesQueryOptions>;
};

export const useSources = ({ queryConfig }: UseSourcesOptions = {}) => {
  return useQuery({
    ...getSourcesQueryOptions(),
    ...queryConfig,
  });
};
