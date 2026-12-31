import { NextRequest } from 'next/server';
import { getAuth } from '@/lib/auth/auth';

// Signs up users in server tests through Better Auth's server API, the same
// code the /api/auth routes run.

let count = 0;

/** The `Cookie` header a browser would send back after these Set-Cookie values. */
export function cookieHeader(setCookies: string[]): string {
  return setCookies.map((c) => c.split(';')[0]).join('; ');
}

/** Signs up a new user and returns them with a signed-in Cookie header. */
export async function signUpTestUser(
  overrides: { name?: string; email?: string; password?: string } = {},
) {
  count += 1;
  const body = {
    name: overrides.name ?? `Test User ${count}`,
    email: overrides.email ?? `user${count}-${Date.now()}@example.com`,
    password: overrides.password ?? 'correct-horse-battery',
  };
  const { headers, response } = await getAuth().api.signUpEmail({
    body,
    returnHeaders: true,
  });
  return {
    user: response.user,
    password: body.password,
    cookie: cookieHeader(headers.getSetCookie()),
  };
}

/** A request carrying the given Cookie header, as a signed-in browser sends. */
export function requestWithCookie(
  url: string,
  cookie?: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) {
  const headers = new Headers(init?.headers);
  if (cookie) headers.set('cookie', cookie);
  return new NextRequest(new URL(url, 'http://localhost:3456'), {
    ...init,
    headers,
  });
}
