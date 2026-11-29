import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api-client';
import type { MutationConfig } from '@/lib/react-query';
import type { Skill } from '@/types/skills';
import { getSkillQueryOptions } from './get-skill';

export const updateSkillConfigInputSchema = z.object({
  selfHealingEnabled: z.boolean(),
  selfHealingMode: z.enum([
    'analysis_only',
    'analysis_and_fix',
    'fully_automatic',
  ]),
  selfHealingThreshold: z.number().int().min(1).max(100),
});

export type UpdateSkillConfigInput = z.infer<
  typeof updateSkillConfigInputSchema
>;

export const updateSkillConfig = ({
  skillId,
  sourceId,
  data,
}: {
  skillId: string;
  sourceId?: string;
  data: UpdateSkillConfigInput;
}): Promise<Skill> => {
  return api.patch(`/api/v2/skills/${skillId}`, data, {
    params: { source: sourceId },
  });
};

type UseUpdateSkillConfigOptions = {
  mutationConfig?: MutationConfig<typeof updateSkillConfig>;
};

export const useUpdateSkillConfig = ({
  mutationConfig,
}: UseUpdateSkillConfigOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      const [, { skillId, sourceId }] = args;
      queryClient.invalidateQueries({
        queryKey: getSkillQueryOptions({ skillId, sourceId }).queryKey,
      });
      queryClient.invalidateQueries({ queryKey: ['skills'] });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: updateSkillConfig,
  });
};
