import { randomUUID } from 'node:crypto';
import { and, count, desc, eq, inArray, ne, notInArray } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { thresholdAlerts } from '@/lib/db/schema/settings';
import type { ThresholdAlert } from '@/types/events';

// Every read and write of threshold alerts. The threshold monitor decides
// when a session breaches a threshold; this module records it.

type AlertRow = typeof thresholdAlerts.$inferSelect;

export function mapAlertRow(row: AlertRow): ThresholdAlert {
  return {
    id: row.id,
    sessionId: row.sessionId,
    source: row.source,
    project: row.project,
    title: row.title,
    thresholdType: row.thresholdType as ThresholdAlert['thresholdType'],
    thresholdValue: row.thresholdValue,
    actualValue: row.actualValue,
    status: row.status as ThresholdAlert['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    resolvedAt: row.resolvedAt ?? null,
    sessionCost: row.sessionCost,
    sessionTokens: row.sessionTokens,
    sessionDurationMs: row.sessionDurationMs,
  };
}

export async function listAlerts(opts: {
  status: string | null;
  limit: number;
  offset: number;
}) {
  const db = getDb();
  const where = opts.status
    ? eq(thresholdAlerts.status, opts.status)
    : undefined;

  const rows = await db
    .select()
    .from(thresholdAlerts)
    .where(where)
    .orderBy(desc(thresholdAlerts.createdAt))
    .limit(opts.limit)
    .offset(opts.offset);
  const [{ total }] = await db
    .select({ total: count() })
    .from(thresholdAlerts)
    .where(where);
  const [{ activeCount }] = await db
    .select({ activeCount: count() })
    .from(thresholdAlerts)
    .where(eq(thresholdAlerts.status, 'active'));

  return { alerts: rows.map(mapAlertRow), total, activeCount };
}

/** Returns the updated alert, or null when no alert has this id. */
export async function setAlertStatus(
  id: string,
  status: 'dismissed' | 'resolved',
): Promise<ThresholdAlert | null> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select({
        sessionId: thresholdAlerts.sessionId,
        thresholdType: thresholdAlerts.thresholdType,
      })
      .from(thresholdAlerts)
      .where(eq(thresholdAlerts.id, id));
    if (!existing) return null;

    const now = Date.now();
    const change = { status, resolvedAt: now, updatedAt: now };
    // Dismiss or resolve every active alert for the same session and
    // threshold type, so no duplicate stays behind.
    await tx
      .update(thresholdAlerts)
      .set(change)
      .where(
        and(
          eq(thresholdAlerts.sessionId, existing.sessionId),
          eq(thresholdAlerts.thresholdType, existing.thresholdType),
          eq(thresholdAlerts.status, 'active'),
        ),
      );
    // And the alert itself, if it was not active.
    const [row] = await tx
      .update(thresholdAlerts)
      .set(change)
      .where(
        and(eq(thresholdAlerts.id, id), ne(thresholdAlerts.status, status)),
      )
      .returning();
    if (row) return mapAlertRow(row);

    const [current] = await tx
      .select()
      .from(thresholdAlerts)
      .where(eq(thresholdAlerts.id, id));
    return mapAlertRow(current);
  });
}

export interface Breach {
  sessionId: string;
  source: string;
  project: string;
  title: string;
  thresholdType: 'cost' | 'duration';
  thresholdValue: number;
  actualValue: number;
  sessionCost: number;
  sessionTokens: number;
  sessionDurationMs: number;
}

export type BreachResult =
  | { outcome: 'dismissed' }
  | { outcome: 'created' | 'updated'; alert: ThresholdAlert };

/**
 * Records that an active session is over a threshold: creates its alert, or
 * updates the numbers on the one already open. Returns `dismissed` when the
 * user dismissed this session's alert, which also stops Teams notifications
 * for it until the session ends.
 */
export async function recordBreach(breach: Breach): Promise<BreachResult> {
  const db = getDb();
  const sameAlert = and(
    eq(thresholdAlerts.sessionId, breach.sessionId),
    eq(thresholdAlerts.thresholdType, breach.thresholdType),
  );

  const [dismissed] = await db
    .select({ id: thresholdAlerts.id })
    .from(thresholdAlerts)
    .where(and(sameAlert, eq(thresholdAlerts.status, 'dismissed')))
    .limit(1);
  if (dismissed) return { outcome: 'dismissed' };

  const now = Date.now();
  const [updated] = await db
    .update(thresholdAlerts)
    .set({
      actualValue: breach.actualValue,
      sessionCost: breach.sessionCost,
      sessionTokens: breach.sessionTokens,
      sessionDurationMs: breach.sessionDurationMs,
      updatedAt: now,
    })
    .where(and(sameAlert, eq(thresholdAlerts.status, 'active')))
    .returning();
  if (updated) return { outcome: 'updated', alert: mapAlertRow(updated) };

  const [created] = await db
    .insert(thresholdAlerts)
    .values({
      ...breach,
      id: randomUUID(),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return { outcome: 'created', alert: mapAlertRow(created) };
}

/** Resolves the active alerts of sessions that are no longer running. */
export async function resolveEndedSessionAlerts(
  activeSessionIds: string[],
): Promise<ThresholdAlert[]> {
  const now = Date.now();
  const rows = await getDb()
    .update(thresholdAlerts)
    .set({ status: 'resolved', resolvedAt: now, updatedAt: now })
    .where(
      and(
        eq(thresholdAlerts.status, 'active'),
        activeSessionIds.length > 0
          ? notInArray(thresholdAlerts.sessionId, activeSessionIds)
          : undefined,
      ),
    )
    .returning();
  return rows.map(mapAlertRow);
}

/** Records that Teams was told about these sessions' active alerts. */
export async function markNotifiedInTeams(sessionIds: string[]): Promise<void> {
  if (sessionIds.length === 0) return;
  await getDb()
    .update(thresholdAlerts)
    .set({ notifiedTeams: true })
    .where(
      and(
        inArray(thresholdAlerts.sessionId, sessionIds),
        eq(thresholdAlerts.status, 'active'),
      ),
    );
}
