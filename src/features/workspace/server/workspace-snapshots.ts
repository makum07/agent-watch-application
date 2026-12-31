import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { sessionHistory, workspaceSnapshots } from '@/lib/db/schema/sessions';
import { stripNul } from '@/lib/db/write-helpers';
import type { WorkspaceSnapshot } from '@/types/workspace';

/** The condition "this snapshot is `userId`'s, of this session". */
function ownSnapshots(userId: string, sessionId: string) {
  return and(
    eq(workspaceSnapshots.userId, userId),
    eq(workspaceSnapshots.sessionId, sessionId),
  );
}

/**
 * Saves a layout of one of the user's opened sessions. Returns null when the
 * session is not in `userId`'s history (ADR-0009).
 */
export async function saveSnapshot(
  userId: string,
  snapshot: WorkspaceSnapshot,
): Promise<WorkspaceSnapshot | null> {
  const size = Buffer.byteLength(JSON.stringify(snapshot), 'utf8');

  return getDb().transaction(async (tx) => {
    const [session] = await tx
      .select({ id: sessionHistory.sessionId })
      .from(sessionHistory)
      .where(
        and(
          eq(sessionHistory.sessionId, snapshot.sessionId),
          eq(sessionHistory.userId, userId),
        ),
      );
    if (!session) return null;

    if (snapshot.isAutoSave) {
      await tx
        .delete(workspaceSnapshots)
        .where(
          and(
            ownSnapshots(userId, snapshot.sessionId),
            eq(workspaceSnapshots.isAutoSave, true),
          ),
        );
    }

    await tx.insert(workspaceSnapshots).values({
      id: snapshot.id,
      userId,
      sessionId: snapshot.sessionId,
      savedAt: new Date(snapshot.savedAt).getTime(),
      isAutoSave: snapshot.isAutoSave,
      name: snapshot.name,
      snapshotData: stripNul(snapshot),
      snapshotSize: size,
    });
    return snapshot;
  });
}

export async function getAutoSave(
  userId: string,
  sessionId: string,
): Promise<WorkspaceSnapshot | null> {
  const [row] = await getDb()
    .select({ snapshotData: workspaceSnapshots.snapshotData })
    .from(workspaceSnapshots)
    .where(
      and(
        ownSnapshots(userId, sessionId),
        eq(workspaceSnapshots.isAutoSave, true),
      ),
    )
    .orderBy(desc(workspaceSnapshots.savedAt))
    .limit(1);

  return row ? (row.snapshotData as WorkspaceSnapshot) : null;
}

export async function listNamedSnapshots(
  userId: string,
  sessionId: string,
): Promise<WorkspaceSnapshot[]> {
  const rows = await getDb()
    .select({ snapshotData: workspaceSnapshots.snapshotData })
    .from(workspaceSnapshots)
    .where(
      and(
        ownSnapshots(userId, sessionId),
        eq(workspaceSnapshots.isAutoSave, false),
      ),
    )
    .orderBy(desc(workspaceSnapshots.savedAt))
    .limit(20);

  return rows.map((row) => row.snapshotData as WorkspaceSnapshot);
}

/** Deletes one of the user's snapshots of the session; false when there is no such snapshot. */
export async function deleteSnapshot(
  userId: string,
  sessionId: string,
  snapshotId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(workspaceSnapshots)
    .where(
      and(
        eq(workspaceSnapshots.id, snapshotId),
        ownSnapshots(userId, sessionId),
      ),
    )
    .returning({ id: workspaceSnapshots.id });
  return deleted.length > 0;
}
