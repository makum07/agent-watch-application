import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { signUpWithEmail } from '@/lib/auth/auth-client';
import { MIN_PASSWORD_LENGTH } from '@/lib/auth/rules';
import type { MutationConfig } from '@/lib/react-query';

export const signUpInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name'),
  email: z.email('Enter a valid email address'),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`),
});

export type SignUpInput = z.infer<typeof signUpInputSchema>;

/** Creates the account through Better Auth's /api/auth/sign-up/email and signs in. */
export const signUp = ({ data }: { data: SignUpInput }): Promise<void> =>
  signUpWithEmail(data);

type UseSignUpOptions = {
  mutationConfig?: MutationConfig<typeof signUp>;
};

export const useSignUp = ({ mutationConfig }: UseSignUpOptions = {}) => {
  return useMutation({ ...mutationConfig, mutationFn: signUp });
};
