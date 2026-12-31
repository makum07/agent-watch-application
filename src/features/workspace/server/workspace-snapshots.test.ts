import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { sessionHistory } from '@/lib/db/schema/sessions';
import { resetSessions } from '@/testing/session-fixtures';
import type { WorkspaceSnapshot } from '@/types/workspace';
import {
  deleteSnapshot,
  getAutoSave,
  listNamedSnapshots,
  saveSnapshot,
} from './workspace-snapshots';

beforeEach(async () => {
  await resetSessions();
  // Snapshots belong to a session's history row.
  await getDb()
    .insert(sessionHistory)
    .values(
      ['s1', 's2'].map((id) => ({
        sessionId: id,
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
      snapshot({ id: 'auto_1', isAutoSave: true, name: null }),
    );
    await saveSnapshot(
      snapshot({
        id: 'auto_2',
        isAutoSave: true,
        name: null,
        savedAt: '2026-01-02T00:00:00.000Z',
      }),
    );
    await saveSnapshot(snapshot({ id: 'named' }));

    expect((await getAutoSave('s1'))?.id).toBe('auto_2');
    expect((await listNamedSnapshots('s1')).map((s) => s.id)).toEqual([
      'named',
    ]);
    expect(await getAutoSave('s2')).toBeNull();
  });

  it('deletes a snapshot only through its own session', async () => {
    await saveSnapshot(snapshot({ id: 'named' }));

    expect(await deleteSnapshot('s2', 'named')).toBe(false);
    expect(await listNamedSnapshots('s1')).toHaveLength(1);
    expect(await deleteSnapshot('s1', 'named')).toBe(true);
    expect(await listNamedSnapshots('s1')).toEqual([]);
  });

  it('returns the saved layout as it was sent', async () => {
    const saved = snapshot({ id: 'named', globalSearchQuery: 'billing' });
    await saveSnapshot(saved);

    expect((await listNamedSnapshots('s1'))[0]).toEqual(saved);
  });
});
