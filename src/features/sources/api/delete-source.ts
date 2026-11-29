import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { SourceStatus } from '../types/source-status';
import { getSourcesQueryOptions } from './get-sources';

/** Removes a user-added data source and resolves to the updated list. */
export const deleteSource = async ({
  sourceId,
}: {
  sourceId: string;
}): Promise<SourceStatus[]> => {
  const { sources } = await api.delete<{ sources?: SourceStatus[] }>(
    `/api/v2/sources/${sourceId}`,
  );
  return sources ?? [];
};

type UseDeleteSourceOptions = {
  mutationConfig?: MutationConfig<typeof deleteSource>;
};

export const useDeleteSource = ({
  mutationConfig,
}: UseDeleteSourceOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({
        queryKey: getSourcesQueryOptions().queryKey,
      });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteSource,
  });
};
