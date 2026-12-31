import { createAuthClient } from 'better-auth/client';
import { ApiError } from '@/lib/api-client';

// The browser side of sign-in (ADR-0008): the only client code that knows
// Better Auth. It calls Better Auth's routes under /api/auth and turns their
// errors into the app's ApiError, so forms show them like any other.

type Client = ReturnType<typeof createAuthClient>;

let client: Client | undefined;

function authClient(): Client {
  // Created on first use in the browser, against whatever address the app
  // was opened at.
  client ??= createAuthClient({ baseURL: window.location.origin });
  return client;
}

type Result = {
  error: { message?: string; status: number; statusText?: string } | null;
};

function throwOnError(result: Result): void {
  if (!result.error) return;
  throw new ApiError(
    result.error.message || result.error.statusText || 'Something went wrong',
    result.error.status,
  );
}

export async function signInWithEmail(input: {
  email: string;
  password: string;
}): Promise<void> {
  throwOnError(await authClient().signIn.email(input));
}

export async function signUpWithEmail(input: {
  name: string;
  email: string;
  password: string;
}): Promise<void> {
  throwOnError(await authClient().signUp.email(input));
}

export async function signOutOfApp(): Promise<void> {
  throwOnError(await authClient().signOut());
}
