import { NextResponse, type NextRequest } from 'next/server';
import { paths } from '@/config/paths';
import { isPublicPage } from '@/lib/auth/redirects';
import { checkSession } from '@/lib/auth/session';

// Request interception (Next.js "proxy", formerly middleware): every page
// needs a signed-in user, so a visitor without a valid session goes to the
// sign-in page and comes back afterwards (ADR-0008). API routes are left
// out by the matcher: they check the session themselves and answer 401.

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublicPage(pathname)) return NextResponse.next();

  // The full check against the database, not just whether a cookie is
  // present, because server-rendered pages read data straight away.
  const { user, setCookies } = await checkSession(request.headers);
  if (!user) {
    return NextResponse.redirect(
      new URL(paths.signIn.getHref(pathname + search), request.url),
    );
  }

  const response = NextResponse.next();
  // Better Auth extends a session that is in use; pass on its new cookie.
  for (const cookie of setCookies)
    response.headers.append('set-cookie', cookie);
  return response;
}

export const config = {
  // Everything but API routes, Next.js's own files and static files such as
  // the logo (any path ending in an extension).
  matcher: ['/((?!api/|_next/|.*\\.[A-Za-z0-9]+$).*)'],
};
