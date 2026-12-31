import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { thresholdAlerts } from '@/lib/db/schema/settings';
import { createTestUser } from '@/testing/users';
import {
  listAlerts,
  markNotifiedInTeams,
  recordBreach,
  resolveEndedSessionAlerts,
  setAlertStatus,
  type Breach,
} from './alert-store';

let me: string;
beforeAll(async () => {
  me = await createTestUser();
});

async function insertAlert(
  id: string,
  fields: {
    userId?: string;
    sessionId?: string;
    type?: 'cost' | 'duration';
    status?: string;
    createdAt?: number;
  } = {},
) {
  await getDb()
    .insert(thresholdAlerts)
    .values({
      id,
      userId: fields.userId ?? me,
      sessionId: fields.sessionId ?? 's1',
      source: 'default',
      project: 'proj',
      title: 'A session',
      thresholdType: fields.type ?? 'cost',
      thresholdValue: 5,
      actualValue: 7.5,
      status: fields.status ?? 'active',
      createdAt: fields.createdAt ?? 1,
      updatedAt: fields.createdAt ?? 1,
      sessionCost: 7.5,
      sessionTokens: 1000,
      sessionDurationMs: 60000,
    });
}

function breach(overrides: Partial<Breach> = {}): Breach {
  return {
    sessionId: 's1',
    source: 'Default',
    project: 'proj',
    title: 'A session',
    thresholdType: 'cost',
    thresholdValue: 5,
    actualValue: 6,
    sessionCost: 6,
    sessionTokens: 1000,
    sessionDurationMs: 60000,
    ...overrides,
  };
}

async function statuses() {
  const { alerts } = await listAlerts(me, {
    status: null,
    limit: 50,
    offset: 0,
  });
  return Object.fromEntries(alerts.map((a) => [a.id, a.status]));
}

beforeEach(async () => {
  await getDb().delete(thresholdAlerts);
});

describe('listAlerts', () => {
  it('returns newest first with totals and the active count', async () => {
    await insertAlert('old', { createdAt: 1, status: 'resolved' });
    await insertAlert('new', { createdAt: 2, sessionId: 's2' });

    const result = await listAlerts(me, { status: null, limit: 50, offset: 0 });

    expect(result.alerts.map((a) => a.id)).toEqual(['new', 'old']);
    expect(result.total).toBe(2);
    expect(result.activeCount).toBe(1);
    expect(result.alerts[0]).toMatchObject({
      sessionId: 's2',
      thresholdType: 'cost',
      actualValue: 7.5,
      sessionTokens: 1000,
      resolvedAt: null,
    });
  });

  it('filters by status and pages with limit and offset', async () => {
    await insertAlert('a', { createdAt: 1 });
    await insertAlert('b', { createdAt: 2, sessionId: 's2' });
    await insertAlert('c', {
      createdAt: 3,
      sessionId: 's3',
      status: 'dismissed',
    });

    const result = await listAlerts(me, {
      status: 'active',
      limit: 1,
      offset: 1,
    });

    expect(result.alerts.map((a) => a.id)).toEqual(['a']);
    expect(result.total).toBe(2);
  });
});

describe('setAlertStatus', () => {
  it('returns null for an unknown alert', async () => {
    expect(await setAlertStatus(me, 'missing', 'dismissed')).toBeNull();
  });

  it('dismisses every active alert for the same session and threshold type', async () => {
    await insertAlert('first');
    await insertAlert('duplicate');
    await insertAlert('other-type', { type: 'duration' });

    const alert = await setAlertStatus(me, 'first', 'dismissed');

    expect(alert).toMatchObject({ id: 'first', status: 'dismissed' });
    expect(alert!.resolvedAt).not.toBeNull();
    expect(await statuses()).toEqual({
      first: 'dismissed',
      duplicate: 'dismissed',
      'other-type': 'active',
    });
  });
});

describe('recordBreach', () => {
  it('creates an alert, then updates the same one while the session runs', async () => {
    const first = await recordBreach(me, breach({ actualValue: 6 }));
    const second = await recordBreach(
      me,
      breach({ actualValue: 9, sessionCost: 9 }),
    );

    expect(first.outcome).toBe('created');
    expect(second.outcome).toBe('updated');
    const { alerts } = await listAlerts(me, {
      status: null,
      limit: 50,
      offset: 0,
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ actualValue: 9, sessionCost: 9 });
  });

  it('reports a dismissed alert, so the monitor leaves it out of Teams', async () => {
    const created = await recordBreach(me, breach());
    if (created.outcome === 'dismissed') throw new Error('unexpected');
    await setAlertStatus(me, created.alert.id, 'dismissed');

    expect(await recordBreach(me, breach({ actualValue: 12 }))).toEqual({
      outcome: 'dismissed',
    });
    expect(Object.values(await statuses())).toEqual(['dismissed']);
  });

  it('keeps a cost alert and a duration alert apart', async () => {
    await recordBreach(me, breach({ thresholdType: 'cost' }));
    await recordBreach(me, breach({ thresholdType: 'duration' }));

    const { alerts } = await listAlerts(me, {
      status: null,
      limit: 50,
      offset: 0,
    });
    expect(alerts.map((a) => a.thresholdType).sort()).toEqual([
      'cost',
      'duration',
    ]);
  });
});

describe('resolveEndedSessionAlerts', () => {
  it('resolves active alerts of sessions that stopped and returns them', async () => {
    await insertAlert('running', { sessionId: 'still-running' });
    await insertAlert('ended', { sessionId: 'finished' });
    await insertAlert('dismissed', { sessionId: 'gone', status: 'dismissed' });

    const resolved = await resolveEndedSessionAlerts(me, ['still-running']);

    expect(resolved.map((a) => a.id)).toEqual(['ended']);
    expect(await statuses()).toEqual({
      running: 'active',
      ended: 'resolved',
      dismissed: 'dismissed',
    });
  });

  it('resolves every active alert when no session is running', async () => {
    await insertAlert('a');
    await insertAlert('b', { sessionId: 's2' });

    const resolved = await resolveEndedSessionAlerts(me, []);

    expect(resolved).toHaveLength(2);
  });
});

describe('markNotifiedInTeams', () => {
  it('marks only the active alerts of the given sessions', async () => {
    await insertAlert('told', { sessionId: 's1' });
    await insertAlert('other', { sessionId: 's2' });

    await markNotifiedInTeams(me, ['s1']);

    const rows = await getDb()
      .select({
        id: thresholdAlerts.id,
        notified: thresholdAlerts.notifiedTeams,
      })
      .from(thresholdAlerts);
    expect(Object.fromEntries(rows.map((r) => [r.id, r.notified]))).toEqual({
      told: true,
      other: false,
    });
  });
});

describe("another user's alerts", () => {
  it('are not listed, changed, resolved or updated', async () => {
    const other = await createTestUser();
    await insertAlert('theirs', { userId: other });

    expect(
      (await listAlerts(me, { status: null, limit: 50, offset: 0 })).total,
    ).toBe(0);
    expect(await setAlertStatus(me, 'theirs', 'dismissed')).toBeNull();
    expect(await resolveEndedSessionAlerts(me, [])).toEqual([]);
    // A breach of the same session is filed as the user's own alert.
    expect((await recordBreach(me, breach())).outcome).toBe('created');

    const { alerts } = await listAlerts(other, {
      status: null,
      limit: 50,
      offset: 0,
    });
    expect(alerts.map((a) => [a.id, a.status, a.actualValue])).toEqual([
      ['theirs', 'active', 7.5],
    ]);
  });
});
