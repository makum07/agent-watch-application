import { beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from '@/lib/db/database';
import type { WorkspaceSnapshot } from '@/types/workspace';
import {
  deleteSnapshot,
  getAutoSave,
  listNamedSnapshots,
  saveSnapshot,
} from './workspace-snapshots';

beforeEach(() => {
  getDatabase().prepare('DELETE FROM workspace_snapshots').run();
  // Snapshots belong to a session's history row.
  const addHistory = getDatabase().prepare(
    'INSERT OR IGNORE INTO session_history (session_id, title, project, first_opened, last_opened) VALUES (?, ?, ?, ?, ?)',
  );
  for (const id of ['s1', 's2']) addHistory.run(id, id, 'proj', 0, 0);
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
  it('keeps one auto-save per session, apart from named layouts', () => {
    saveSnapshot(snapshot({ id: 'auto_1', isAutoSave: true, name: null }));
    saveSnapshot(
      snapshot({
        id: 'auto_2',
        isAutoSave: true,
        name: null,
        savedAt: '2026-01-02T00:00:00.000Z',
      }),
    );
    saveSnapshot(snapshot({ id: 'named' }));

    expect(getAutoSave('s1')?.id).toBe('auto_2');
    expect(listNamedSnapshots('s1').map((s) => s.id)).toEqual(['named']);
    expect(getAutoSave('s2')).toBeNull();
  });

  it('deletes a snapshot only through its own session', () => {
    saveSnapshot(snapshot({ id: 'named' }));

    expect(deleteSnapshot('s2', 'named')).toBe(false);
    expect(listNamedSnapshots('s1')).toHaveLength(1);
    expect(deleteSnapshot('s1', 'named')).toBe(true);
    expect(listNamedSnapshots('s1')).toEqual([]);
  });
});
