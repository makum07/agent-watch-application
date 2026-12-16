import { getDatabase } from '@/lib/db/database';
import type { ThresholdAlert } from '@/types/events';

export function mapAlertRow(row: Record<string, unknown>): ThresholdAlert {
  return {
    id: row.id as string,
    sessionId: row.session_id as string,
    source: row.source as string,
    project: row.project as string,
    title: row.title as string,
    thresholdType: row.threshold_type as 'cost' | 'duration',
    thresholdValue: row.threshold_value as number,
    actualValue: row.actual_value as number,
    status: row.status as 'active' | 'resolved' | 'dismissed',
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
    resolvedAt: (row.resolved_at as number) ?? null,
    sessionCost: row.session_cost as number,
    sessionTokens: row.session_tokens as number,
    sessionDurationMs: row.session_duration_ms as number,
  };
}

export function listAlerts(opts: {
  status: string | null;
  limit: number;
  offset: number;
}) {
  const db = getDatabase();

  let query = 'SELECT * FROM threshold_alerts';
  const params: unknown[] = [];

  if (opts.status) {
    query += ' WHERE status = ?';
    params.push(opts.status);
  }

  query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(opts.limit, opts.offset);

  const rows = db.prepare(query).all(...params) as Record<string, unknown>[];
  const alerts = rows.map(mapAlertRow);

  let countQuery = 'SELECT COUNT(*) as count FROM threshold_alerts';
  const countParams: unknown[] = [];
  if (opts.status) {
    countQuery += ' WHERE status = ?';
    countParams.push(opts.status);
  }
  const total = (
    db.prepare(countQuery).get(...countParams) as { count: number }
  ).count;
  const activeCount = (
    db
      .prepare(
        'SELECT COUNT(*) as count FROM threshold_alerts WHERE status = ?',
      )
      .get('active') as { count: number }
  ).count;

  return { alerts, total, activeCount };
}

/** Returns the updated alert, or null when no alert has this id. */
export function setAlertStatus(
  id: string,
  status: 'dismissed' | 'resolved',
): ThresholdAlert | null {
  const db = getDatabase();
  const now = Date.now();

  const existing = db
    .prepare(
      'SELECT id, session_id, threshold_type FROM threshold_alerts WHERE id = ?',
    )
    .get(id) as
    { id: string; session_id: string; threshold_type: string } | undefined;
  if (!existing) return null;

  // Dismiss/resolve all active alerts for the same session+type to prevent duplicates
  db.prepare(
    `UPDATE threshold_alerts SET status = ?, resolved_at = ?, updated_at = ? WHERE session_id = ? AND threshold_type = ? AND status = 'active'`,
  ).run(status, now, now, existing.session_id, existing.threshold_type);

  // Also update the target alert if it wasn't active
  db.prepare(
    `UPDATE threshold_alerts SET status = ?, resolved_at = ?, updated_at = ? WHERE id = ? AND status != ?`,
  ).run(status, now, now, id, status);

  const row = db
    .prepare('SELECT * FROM threshold_alerts WHERE id = ?')
    .get(id) as Record<string, unknown>;
  return mapAlertRow(row);
}
