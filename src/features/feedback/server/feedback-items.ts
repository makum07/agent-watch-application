import { randomUUID } from 'crypto';
import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { ownsSession } from '@/lib/db/ownership';
import { feedbackItems } from '@/lib/db/schema/feedback';
import { stripNul } from '@/lib/db/write-helpers';
import type { FeedbackCategory, FeedbackItem } from '@/types/feedback';

type FeedbackRow = typeof feedbackItems.$inferSelect;

function mapItem(row: FeedbackRow): FeedbackItem {
  return {
    id: row.id,
    sessionId: row.sessionId,
    agentId: row.agentId,
    messageId: row.messageId,
    artifactId: row.artifactId,
    category: row.category as FeedbackCategory,
    text: row.text,
    agentName: row.agentName,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

/** The condition "this feedback item is `userId`'s, on this session". */
function ownItems(userId: string, sessionId: string) {
  return and(
    eq(feedbackItems.userId, userId),
    eq(feedbackItems.sessionId, sessionId),
  );
}

/** The user's feedback items on a session, oldest first. */
export async function listFeedbackItems(
  userId: string,
  sessionId: string,
): Promise<FeedbackItem[]> {
  const rows = await getDb()
    .select()
    .from(feedbackItems)
    .where(ownItems(userId, sessionId))
    .orderBy(asc(feedbackItems.createdAt));
  return rows.map(mapItem);
}

export type NewFeedbackItem = {
  agentId: string;
  category: string;
  text: string;
  agentName?: string | null;
  messageId?: string | null;
  artifactId?: string | null;
};

/** Returns null when the session is not `userId`'s. */
export async function createFeedbackItem(
  userId: string,
  sessionId: string,
  input: NewFeedbackItem,
): Promise<FeedbackItem | null> {
  if (!(await ownsSession(userId, sessionId))) return null;
  // Feedback text is often copied from an analysis finding, which is
  // Claude's output and may carry NUL characters Postgres rejects.
  const [row] = await getDb()
    .insert(feedbackItems)
    .values(
      stripNul({
        id: randomUUID(),
        userId,
        sessionId,
        agentId: input.agentId,
        messageId: input.messageId ?? null,
        artifactId: input.artifactId ?? null,
        category: input.category,
        text: input.text.trim(),
        agentName: input.agentName ?? null,
        createdAt: Date.now(),
      }),
    )
    .returning();
  return mapItem(row);
}

/** Updates the given fields; returns null when the user has no item with this id on the session. */
export async function updateFeedbackItem(
  userId: string,
  sessionId: string,
  itemId: string,
  updates: { text?: string; category?: string },
): Promise<FeedbackItem | null> {
  const set: { text?: string; category?: string } = {};
  if (updates.text?.trim()) set.text = stripNul(updates.text.trim());
  if (updates.category) set.category = updates.category;

  const where = and(eq(feedbackItems.id, itemId), ownItems(userId, sessionId));
  const [row] =
    Object.keys(set).length > 0
      ? await getDb().update(feedbackItems).set(set).where(where).returning()
      : await getDb().select().from(feedbackItems).where(where);
  return row ? mapItem(row) : null;
}

/** Returns false when the user has no item with this id on the session. */
export async function deleteFeedbackItem(
  userId: string,
  sessionId: string,
  itemId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(feedbackItems)
    .where(and(eq(feedbackItems.id, itemId), ownItems(userId, sessionId)))
    .returning({ id: feedbackItems.id });
  return deleted.length > 0;
}
