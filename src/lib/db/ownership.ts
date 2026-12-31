import { and, eq, type Column } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { conversations } from '@/lib/db/schema/sessions';

// Every row belongs to a user (ADR-0009). Services take the signed-in
// user's id as their first parameter and filter every query by it; these
// helpers cover the tables that are owned through a session.

/**
 * The condition "this session is indexed and belongs to `userId`". Pass a
 * column, such as `agents.sessionId`, to join a session's rows to it.
 */
export function sessionOwnedBy(userId: string, sessionId: string | Column) {
  return and(eq(conversations.id, sessionId), eq(conversations.userId, userId));
}

/**
 * Whether `userId` owns the session. A session another user indexed, or one
 * nobody has claimed, is not theirs: callers answer 404 as if it did not
 * exist.
 */
export async function ownsSession(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: conversations.id })
    .from(conversations)
    .where(sessionOwnedBy(userId, sessionId))
    .limit(1);
  return !!row;
}
