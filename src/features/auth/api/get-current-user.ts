import { queryOptions, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';
import type { User } from '@/types/user';

export const getCurrentUser = (): Promise<User> => api.get<User>('/api/v2/me');

export const getCurrentUserQueryOptions = () => {
  return queryOptions({
    queryKey: ['current-user'],
    queryFn: getCurrentUser,
    // Who is signed in only changes on sign-in or sign-out, which reload the page.
    staleTime: Infinity,
  });
};

type UseCurrentUserOptions = {
  queryConfig?: QueryConfig<typeof getCurrentUserQueryOptions>;
};

export const useCurrentUser = ({ queryConfig }: UseCurrentUserOptions = {}) => {
  return useQuery({
    ...getCurrentUserQueryOptions(),
    ...queryConfig,
  });
};
