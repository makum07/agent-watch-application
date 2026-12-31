import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { signInWithEmail } from '@/lib/auth/auth-client';
import type { MutationConfig } from '@/lib/react-query';

export const signInInputSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

export type SignInInput = z.infer<typeof signInInputSchema>;

/** Signs in through Better Auth's /api/auth/sign-in/email; the session arrives as a cookie. */
export const signIn = ({ data }: { data: SignInInput }): Promise<void> =>
  signInWithEmail(data);

type UseSignInOptions = {
  mutationConfig?: MutationConfig<typeof signIn>;
};

export const useSignIn = ({ mutationConfig }: UseSignInOptions = {}) => {
  return useMutation({ ...mutationConfig, mutationFn: signIn });
};
