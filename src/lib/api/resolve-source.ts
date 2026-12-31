import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { getDb } from '@/lib/db/client';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { conversations } from '@/lib/db/schema/sessions';

/**
 * Resolve the active source for a request with no session to look up
 * (session-less catalogs like skills). Priority: ?source= param → aw-source
 * cookie. Unlike resolveSessionSource, there's nothing to fall back to
 * looking up — callers get whichever source is active, same as the home page.
 */
export async function resolveSourceFromRequest(
  req: NextRequest,
): Promise<string | undefined> {
  const paramSource = req.nextUrl.searchParams.get('source') ?? undefined;
  if (paramSource) return paramSource;
  const cookieStore = await cookies();
  return cookieStore.get('aw-source')?.value ?? undefined;
}

/**
 * Resolve which source a session belongs to: the source the user indexed
 * it from, or, for a session they have not indexed, the ?source= param,
 * then the aw-source cookie.
 */
export async function resolveSessionSource(
  req: NextRequest,
  userId: string,
  sessionId: string,
): Promise<string | undefined> {
  const [indexed] = await getDb()
    .select({ sourceId: conversations.sourceId })
    .from(conversations)
    .where(sessionOwnedBy(userId, sessionId));
  if (indexed) return indexed.sourceId;

  const paramSource = req.nextUrl.searchParams.get('source') ?? undefined;
  const cookieStore = await cookies();
  return paramSource ?? cookieStore.get('aw-source')?.value ?? undefined;
}
