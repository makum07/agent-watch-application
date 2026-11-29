import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { SourceStatus } from '../types/source-status';
import { getSourcesQueryOptions } from './get-sources';

export const createSourceInputSchema = z.object({
  label: z.string().trim().min(1, 'Required'),
  path: z.string().trim().min(1, 'Required'),
});

export type CreateSourceInput = z.infer<typeof createSourceInputSchema>;

/** Adds a data source and resolves to the updated list. */
export const createSource = async ({
  data,
}: {
  data: CreateSourceInput;
}): Promise<SourceStatus[]> => {
  const { sources } = await api.post<{ sources?: SourceStatus[] }>(
    '/api/v2/sources',
    data,
  );
  return sources ?? [];
};

type UseCreateSourceOptions = {
  mutationConfig?: MutationConfig<typeof createSource>;
};

export const useCreateSource = ({
  mutationConfig,
}: UseCreateSourceOptions = {}) => {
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
    mutationFn: createSource,
  });
};
