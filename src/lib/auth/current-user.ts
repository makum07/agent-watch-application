import { headers } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { getUserFromHeaders, type CurrentUser } from './session';

// The signed-in user for server components and route handlers (ADR-0008).

/** The signed-in user, for server components; null when nobody is signed in. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  return getUserFromHeaders(await headers());
}

/** The 401 every route returns to a caller with no valid session. */
export function unauthorized(): NextResponse {
  return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
}

/**
 * The signed-in user, or a 401 response for the route handler to return:
 * `const user = await requireUser(req); if (user instanceof Response) return user;`
 */
export async function requireUser(
  req: Request,
): Promise<CurrentUser | NextResponse> {
  return (await getUserFromHeaders(req.headers)) ?? unauthorized();
}

/**
 * Wraps a route handler so it only runs for a signed-in user, which it
 * receives as its third argument. Every /api/v2 route is wrapped in this;
 * route-auth.test.ts fails on one that is not.
 */
export function withUser<Context>(
  handler: (
    req: NextRequest,
    context: Context,
    user: CurrentUser,
  ) => Response | Promise<Response>,
) {
  return async (req: NextRequest, context: Context): Promise<Response> => {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    return handler(req, context, user);
  };
}
