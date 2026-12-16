'use client';

import { useEffect, useRef } from 'react';
import { useWorkspaceStore } from '@/store/workspace-store';
import type { WorkspaceSnapshot } from '@/types/workspace';
import { getLatestWorkspaceSnapshot } from '../api/get-latest-workspace-snapshot';
import { useSaveWorkspaceSnapshot } from '../api/save-workspace-snapshot';

/** Auto-saves the layout (debounced) and restores the last auto-save on open. */
export function useWorkspacePersistence(sessionId: string) {
  const store = useWorkspaceStore();
  const { mutate: save } = useSaveWorkspaceSnapshot();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const lastSavedRef = useRef<string>('');

  useEffect(() => {
    if (!sessionId || !store.layout) return;

    const snapshot: WorkspaceSnapshot = {
      id: `auto_${sessionId}`,
      sessionId,
      savedAt: new Date().toISOString(),
      isAutoSave: true,
      name: null,
      layout: store.layout,
      paneStates: store.paneStates,
      sidebarCollapsed: store.sidebarCollapsed,
      sidebarWidth: store.sidebarWidth,
      globalSearchQuery: store.globalSearchQuery,
      activeFilters: store.activeFilters,
    };

    const serialized = JSON.stringify(snapshot);
    if (serialized === lastSavedRef.current) return;

    clearTimeout(debounceRef.current);
    // A failed auto-save is retried on the next layout change.
    debounceRef.current = setTimeout(() => {
      save(
        { snapshot },
        { onSuccess: () => (lastSavedRef.current = serialized) },
      );
    }, 2000);
  }, [
    sessionId,
    store.layout,
    store.paneStates,
    store.sidebarCollapsed,
    store.sidebarWidth,
  ]);

  const restoreSnapshot = async () => {
    try {
      const snapshot = await getLatestWorkspaceSnapshot({ sessionId });
      if (snapshot?.layout) {
        store.setLayout(snapshot.layout);
        if (snapshot.paneStates) {
          Object.entries(snapshot.paneStates).forEach(([paneId, state]) => {
            store.updatePaneState(paneId, state);
          });
        }
        // NOTE: sidebarCollapsed is intentionally NOT written to the store here.
        // The resizable Panel's pixel size is the single source of truth (its
        // onResize sets the store). Writing the boolean directly desyncs it from
        // the panel — the collapsed view renders inside a full-width panel and the
        // expand button can't recover. The caller drives the panel via its ref.
        if (snapshot.sidebarWidth) store.setSidebarWidth(snapshot.sidebarWidth);
      }
      return snapshot;
    } catch {
      return null;
    }
  };

  return { restoreSnapshot };
}
