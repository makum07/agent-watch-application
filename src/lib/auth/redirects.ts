// Which pages need no sign-in, and where to go once signed in (ADR-0008).
// Plain functions, used by the request interception (src/proxy.ts) and by
// the sign-in pages in the browser.

const PUBLIC_PAGES = new Set(['/sign-in', '/sign-up']);

export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.has(pathname.replace(/\/+$/, '') || '/');
}

/**
 * The `next` parameter if it is a path inside AgentWatch, else Home. Only
 * local paths are followed, so a link cannot send someone to another site
 * after they sign in.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  if (next.includes('\\')) return '/';
  if (isPublicPage(next.split(/[?#]/)[0])) return '/';
  return next;
}
