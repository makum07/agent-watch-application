import { and, inArray, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { executionAnalysisCycles } from '@/lib/db/schema/analysis';
import { feedbackItems, improvementCycles } from '@/lib/db/schema/feedback';
import {
  conversations,
  sessionHistory,
  workspaceSnapshots,
} from '@/lib/db/schema/sessions';
import {
  thresholdAlerts,
  unclaimedPreferences,
  userPreferences,
} from '@/lib/db/schema/settings';
import {
  projectContextFiles,
  skillAnalysisCycles,
  skillContextFiles,
} from '@/lib/db/schema/skills';

// Rows written before sign-in existed have no owner (ADR-0009). The first
// sign-in on a machine claims them, so nobody loses the data they had.

/**
 * Gives every row with no owner to `userId`, in one transaction. Tables with
 * a `source_id` give up only rows from `sourceIds` (this machine's data
 * sources); the others give up every unowned row. Preferences move from
 * `unclaimed_preferences` into the user's own.
 */
export async function claimUnownedData(
  userId: string,
  sourceIds: string[],
): Promise<void> {
  await getDb().transaction(async (tx) => {
    for (const table of [conversations, sessionHistory, projectContextFiles]) {
      await tx
        .update(table)
        .set({ userId })
        .where(and(isNull(table.userId), inArray(table.sourceId, sourceIds)));
    }
    for (const table of [
      feedbackItems,
      improvementCycles,
      executionAnalysisCycles,
      skillAnalysisCycles,
      skillContextFiles,
      thresholdAlerts,
      workspaceSnapshots,
    ]) {
      await tx.update(table).set({ userId }).where(isNull(table.userId));
    }

    await tx
      .insert(userPreferences)
      .select(
        tx
          .select({
            userId: sql<string>`${userId}`.as('user_id'),
            key: unclaimedPreferences.key,
            value: unclaimedPreferences.value,
            updatedAt: unclaimedPreferences.updatedAt,
          })
          .from(unclaimedPreferences),
      )
      .onConflictDoNothing();
    await tx.delete(unclaimedPreferences);
  });
}
