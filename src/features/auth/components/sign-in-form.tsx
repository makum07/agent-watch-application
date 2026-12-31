'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { paths } from '@/config/paths';
import { signInInputSchema, useSignIn, type SignInInput } from '../api/sign-in';
import { AuthCard } from './auth-card';
import { AuthField } from './auth-field';
import { FormError } from './form-error';

/** `next` is where to go once signed in, already checked to be a path inside the app. */
export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInInputSchema),
    defaultValues: { email: '', password: '' },
  });
  const signIn = useSignIn({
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
      title="Sign in"
      description="Sign in to see your sessions and skills."
      footer={
        <>
          No account yet?{' '}
          <Link
            href={paths.signUp.getHref(next)}
            className="text-primary underline-offset-4 hover:underline"
          >
            Sign up
          </Link>
        </>
      }
    >
      <form
        noValidate
        onSubmit={form.handleSubmit((data) => signIn.mutate({ data }))}
        className="space-y-4"
      >
        <AuthField
          id="sign-in-email"
          label="Email"
          type="email"
          autoComplete="email"
          autoFocus
          error={errors.email?.message}
          {...form.register('email')}
        />
        <AuthField
          id="sign-in-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...form.register('password')}
        />
        <FormError error={signIn.error} />
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={signIn.isPending || signIn.isSuccess}
        >
          {signIn.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthCard>
  );
}
