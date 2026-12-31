import type { Metadata } from 'next';
import { SignUpForm } from '@/features/auth/components/sign-up-form';
import { safeNextPath } from '@/lib/auth/redirects';

export const metadata: Metadata = { title: 'Sign up — AgentWatch' };

export default async function SignUpPage({
  searchParams,
}: PageProps<'/sign-up'>) {
  const { next } = await searchParams;
  return (
    <SignUpForm next={safeNextPath(typeof next === 'string' ? next : null)} />
  );
}
