import type { User } from '@/types/user';
import { getAuth } from './auth';

// Reads the signed-in user from a request's cookies. Free of Next.js
// imports, so server.ts can use it on WebSocket upgrades.

/** All the rest of the app knows about the signed-in person. */
export type CurrentUser = User;

export interface SessionCheck {
  user: CurrentUser | null;
  /**
   * Set-Cookie values Better Auth wants sent back, such as a session it
   * extended; empty when nothing changed.
   */
  setCookies: string[];
}

/** Checks the session cookie in `headers` against the database. */
export async function checkSession(headers: Headers): Promise<SessionCheck> {
  const { headers: responseHeaders, response } = await getAuth().api.getSession(
    { headers, returnHeaders: true },
  );
  return {
    user: response
      ? {
          id: response.user.id,
          email: response.user.email,
          name: response.user.name,
        }
      : null,
    setCookies: responseHeaders?.getSetCookie() ?? [],
  };
}

export async function getUserFromHeaders(
  headers: Headers,
): Promise<CurrentUser | null> {
  return (await checkSession(headers)).user;
}
