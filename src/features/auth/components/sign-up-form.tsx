'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { paths } from '@/config/paths';
import { MIN_PASSWORD_LENGTH } from '@/lib/auth/rules';
import { signUpInputSchema, useSignUp, type SignUpInput } from '../api/sign-up';
import { AuthCard } from './auth-card';
import { AuthField } from './auth-field';
import { FormError } from './form-error';

/** `next` is where to go once signed up, already checked to be a path inside the app. */
export function SignUpForm({ next }: { next: string }) {
  const router = useRouter();
  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpInputSchema),
    defaultValues: { name: '', email: '', password: '' },
  });
  const signUp = useSignUp({
    mutationConfig: {
      onSuccess: () => {
        router.replace(next);
        router.refresh();
      },
    },
  });
  const { errors } = form.formState;

  return (
    <AuthCard
      title="Create your account"
      description="Your sessions, feedback and skills are kept under this account."
      footer={
        <>
          Already have an account?{' '}
          <Link
            href={paths.signIn.getHref(next)}
            className="text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form
        noValidate
        onSubmit={form.handleSubmit((data) => signUp.mutate({ data }))}
        className="space-y-4"
      >
        <AuthField
          id="sign-up-name"
          label="Name"
          autoComplete="name"
          autoFocus
          error={errors.name?.message}
          {...form.register('name')}
        />
        <AuthField
          id="sign-up-email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...form.register('email')}
        />
        <AuthField
          id="sign-up-password"
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
          error={errors.password?.message}
          {...form.register('password')}
        />
        <FormError error={signUp.error} />
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={signUp.isPending || signUp.isSuccess}
        >
          {signUp.isPending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthCard>
  );
}
