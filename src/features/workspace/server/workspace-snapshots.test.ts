import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { sessionHistory } from '@/lib/db/schema/sessions';
import { fixtureOwner, resetSessions } from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import type { WorkspaceSnapshot } from '@/types/workspace';
import {
  deleteSnapshot,
  getAutoSave,
  listNamedSnapshots,
  saveSnapshot,
} from './workspace-snapshots';

let me: string;
beforeEach(async () => {
  await resetSessions();
  me = await fixtureOwner();
  // Snapshots belong to a session's history row.
  await getDb()
    .insert(sessionHistory)
    .values(
      ['s1', 's2'].map((id) => ({
        sessionId: id,
        userId: me,
        title: id,
        project: 'proj',
        firstOpened: 0,
        lastOpened: 0,
      })),
    );
});

function snapshot(overrides: Partial<WorkspaceSnapshot>): WorkspaceSnapshot {
  return {
    id: 'snap-1',
    sessionId: 's1',
    savedAt: '2026-01-01T00:00:00.000Z',
    isAutoSave: false,
    name: 'Review',
    layout: { type: 'pane', id: 'main', tabs: [], activeTab: 0 },
    paneStates: {},
    sidebarCollapsed: false,
    sidebarWidth: 256,
    globalSearchQuery: null,
    activeFilters: {} as WorkspaceSnapshot['activeFilters'],
    ...overrides,
  };
}

describe('workspace snapshots', () => {
  it('keeps one auto-save per session, apart from named layouts', async () => {
    await saveSnapshot(
      me,
      snapshot({ id: 'auto_1', isAutoSave: true, name: null }),
    );
    await saveSnapshot(
      me,
      snapshot({
        id: 'auto_2',
        isAutoSave: true,
        name: null,
        savedAt: '2026-01-02T00:00:00.000Z',
      }),
    );
    await saveSnapshot(me, snapshot({ id: 'named' }));

    expect((await getAutoSave(me, 's1'))?.id).toBe('auto_2');
    expect((await listNamedSnapshots(me, 's1')).map((s) => s.id)).toEqual([
      'named',
    ]);
    expect(await getAutoSave(me, 's2')).toBeNull();
  });

  it('deletes a snapshot only through its own session', async () => {
    await saveSnapshot(me, snapshot({ id: 'named' }));

    expect(await deleteSnapshot(me, 's2', 'named')).toBe(false);
    expect(await listNamedSnapshots(me, 's1')).toHaveLength(1);
    expect(await deleteSnapshot(me, 's1', 'named')).toBe(true);
    expect(await listNamedSnapshots(me, 's1')).toEqual([]);
  });

  it('returns the saved layout as it was sent', async () => {
    const saved = snapshot({ id: 'named', globalSearchQuery: 'billing' });
    await saveSnapshot(me, saved);

    expect((await listNamedSnapshots(me, 's1'))[0]).toEqual(saved);
  });
});

describe("another user's snapshots", () => {
  it('cannot be read or deleted, and their session takes none', async () => {
    await saveSnapshot(me, snapshot({ id: 'named' }));
    await saveSnapshot(
      me,
      snapshot({ id: 'auto', isAutoSave: true, name: null }),
    );
    const other = await createTestUser();

    expect(await listNamedSnapshots(other, 's1')).toEqual([]);
    expect(await getAutoSave(other, 's1')).toBeNull();
    expect(await deleteSnapshot(other, 's1', 'named')).toBe(false);
    expect(
      await saveSnapshot(other, snapshot({ id: 'theirs', isAutoSave: true })),
    ).toBeNull();

    expect((await getAutoSave(me, 's1'))?.id).toBe('auto');
    expect(await listNamedSnapshots(me, 's1')).toHaveLength(1);
  });
});
