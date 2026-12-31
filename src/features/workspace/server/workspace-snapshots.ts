import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { workspaceSnapshots } from '@/lib/db/schema/sessions';
import { stripNul } from '@/lib/db/write-helpers';
import type { WorkspaceSnapshot } from '@/types/workspace';

export async function saveSnapshot(
  snapshot: WorkspaceSnapshot,
): Promise<WorkspaceSnapshot> {
  const size = Buffer.byteLength(JSON.stringify(snapshot), 'utf8');

  await getDb().transaction(async (tx) => {
    if (snapshot.isAutoSave) {
      await tx
        .delete(workspaceSnapshots)
        .where(
          and(
            eq(workspaceSnapshots.sessionId, snapshot.sessionId),
            eq(workspaceSnapshots.isAutoSave, true),
          ),
        );
    }

    await tx.insert(workspaceSnapshots).values({
      id: snapshot.id,
      sessionId: snapshot.sessionId,
      savedAt: new Date(snapshot.savedAt).getTime(),
      isAutoSave: snapshot.isAutoSave,
      name: snapshot.name,
      snapshotData: stripNul(snapshot),
      snapshotSize: size,
    });
  });

  return snapshot;
}

export async function getAutoSave(
  sessionId: string,
): Promise<WorkspaceSnapshot | null> {
  const [row] = await getDb()
    .select({ snapshotData: workspaceSnapshots.snapshotData })
    .from(workspaceSnapshots)
    .where(
      and(
        eq(workspaceSnapshots.sessionId, sessionId),
        eq(workspaceSnapshots.isAutoSave, true),
      ),
    )
    .orderBy(desc(workspaceSnapshots.savedAt))
    .limit(1);

  return row ? (row.snapshotData as WorkspaceSnapshot) : null;
}

export async function listNamedSnapshots(
  sessionId: string,
): Promise<WorkspaceSnapshot[]> {
  const rows = await getDb()
    .select({ snapshotData: workspaceSnapshots.snapshotData })
    .from(workspaceSnapshots)
    .where(
      and(
        eq(workspaceSnapshots.sessionId, sessionId),
        eq(workspaceSnapshots.isAutoSave, false),
      ),
    )
    .orderBy(desc(workspaceSnapshots.savedAt))
    .limit(20);

  return rows.map((row) => row.snapshotData as WorkspaceSnapshot);
}

/** Deletes one of the session's snapshots; false when the session has no such snapshot. */
export async function deleteSnapshot(
  sessionId: string,
  snapshotId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(workspaceSnapshots)
    .where(
      and(
        eq(workspaceSnapshots.id, snapshotId),
        eq(workspaceSnapshots.sessionId, sessionId),
      ),
    )
    .returning({ id: workspaceSnapshots.id });
  return deleted.length > 0;
}
