import { useMutation, useQueryClient } from '@tanstack/react-query';
import { signOutOfApp } from '@/lib/auth/auth-client';
import type { MutationConfig } from '@/lib/react-query';

export const signOut = (): Promise<void> => signOutOfApp();

type UseSignOutOptions = {
  mutationConfig?: MutationConfig<typeof signOut>;
};

export const useSignOut = ({ mutationConfig }: UseSignOutOptions = {}) => {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig || {};

  return useMutation({
    onSuccess: (...args) => {
      // Nothing cached for this user may show to whoever signs in next.
      queryClient.clear();
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: signOut,
  });
};
