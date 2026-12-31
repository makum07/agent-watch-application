import type { Metadata } from 'next';
import { SignInForm } from '@/features/auth/components/sign-in-form';
import { safeNextPath } from '@/lib/auth/redirects';

export const metadata: Metadata = { title: 'Sign in — AgentWatch' };

export default async function SignInPage({
  searchParams,
}: PageProps<'/sign-in'>) {
  const { next } = await searchParams;
  return (
    <SignInForm next={safeNextPath(typeof next === 'string' ? next : null)} />
  );
}
