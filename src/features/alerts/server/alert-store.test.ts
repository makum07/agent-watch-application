import { beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from '@/lib/db/database';
import { listAlerts, setAlertStatus } from './alert-store';

function insertAlert(
  id: string,
  fields: {
    sessionId?: string;
    type?: 'cost' | 'duration';
    status?: string;
    createdAt?: number;
  } = {},
) {
  getDatabase()
    .prepare(
      `INSERT INTO threshold_alerts (id, session_id, source, project, title, threshold_type, threshold_value, actual_value, status, created_at, updated_at, session_cost, session_tokens, session_duration_ms)
     VALUES (?, ?, 'default', 'proj', 'A session', ?, 5, 7.5, ?, ?, ?, 7.5, 1000, 60000)`,
    )
    .run(
      id,
      fields.sessionId ?? 's1',
      fields.type ?? 'cost',
      fields.status ?? 'active',
      fields.createdAt ?? 1,
      fields.createdAt ?? 1,
    );
}

beforeEach(() => {
  getDatabase().prepare('DELETE FROM threshold_alerts').run();
});

describe('listAlerts', () => {
  it('returns newest first with totals and the active count', () => {
    insertAlert('old', { createdAt: 1, status: 'resolved' });
    insertAlert('new', { createdAt: 2, sessionId: 's2' });

    const result = listAlerts({ status: null, limit: 50, offset: 0 });

    expect(result.alerts.map((a) => a.id)).toEqual(['new', 'old']);
    expect(result.total).toBe(2);
    expect(result.activeCount).toBe(1);
    expect(result.alerts[0]).toMatchObject({
      sessionId: 's2',
      thresholdType: 'cost',
      actualValue: 7.5,
      resolvedAt: null,
    });
  });

  it('filters by status and pages with limit and offset', () => {
    insertAlert('a', { createdAt: 1 });
    insertAlert('b', { createdAt: 2, sessionId: 's2' });
    insertAlert('c', { createdAt: 3, sessionId: 's3', status: 'dismissed' });

    const result = listAlerts({ status: 'active', limit: 1, offset: 1 });

    expect(result.alerts.map((a) => a.id)).toEqual(['a']);
    expect(result.total).toBe(2);
  });
});

describe('setAlertStatus', () => {
  it('returns null for an unknown alert', () => {
    expect(setAlertStatus('missing', 'dismissed')).toBeNull();
  });

  it('dismisses every active alert for the same session and threshold type', () => {
    insertAlert('first');
    insertAlert('duplicate');
    insertAlert('other-type', { type: 'duration' });

    const alert = setAlertStatus('first', 'dismissed');

    expect(alert).toMatchObject({ id: 'first', status: 'dismissed' });
    expect(alert!.resolvedAt).not.toBeNull();
    const byId = Object.fromEntries(
      listAlerts({ status: null, limit: 50, offset: 0 }).alerts.map((a) => [
        a.id,
        a.status,
      ]),
    );
    expect(byId).toEqual({
      first: 'dismissed',
      duplicate: 'dismissed',
      'other-type': 'active',
    });
  });
});
