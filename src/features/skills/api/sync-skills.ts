import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';

/** Rescans the source's sessions and skill folders; resolves to how many skills it registered. */
export const syncSkills = ({
  sourceId,
}: {
  sourceId?: string;
}): Promise<{ synced: number }> => {
  return api.post('/api/v2/skills', undefined, {
    params: { source: sourceId },
  });
};

type UseSyncSkillsOptions = {
  mutationConfig?: MutationConfig<typeof syncSkills>;
};

export const useSyncSkills = ({
  mutationConfig,
}: UseSyncSkillsOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: ['skills'] });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: syncSkills,
  });
};
