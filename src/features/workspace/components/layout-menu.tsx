'use client';

import { useRef, useState } from 'react';
import { useWorkspaceStore } from '@/store/workspace-store';
import { useSaveWorkspaceSnapshot } from '../api/save-workspace-snapshot';
import { useDeleteWorkspaceSnapshot } from '../api/delete-workspace-snapshot';
import { useWorkspaceSnapshots } from '../api/get-workspace-snapshots';
import {
  LayoutDashboard,
  Columns2,
  Rows2,
  Grid2x2,
  Square,
  Save,
  ChevronDown,
  Trash2,
} from 'lucide-react';
import type { LayoutNode, WorkspaceSnapshot } from '@/types/workspace';
import type { Session } from '@/types/session';

// Combined layout menu — presets + save + saved layouts in one dropdown
export function LayoutMenu({
  session,
  setLayout,
  sessionId,
}: {
  session: Session;
  setLayout: (l: LayoutNode | null) => void;
  sessionId: string;
}) {
  const {
    layout,
    paneStates,
    sidebarCollapsed,
    sidebarWidth,
    globalSearchQuery,
    activeFilters,
  } = useWorkspaceStore();
  const [isOpen, setIsOpen] = useState(false);
  const { data: snapshots = [] } = useWorkspaceSnapshots({ sessionId });
  const [saveName, setSaveName] = useState('');
  const save = useSaveWorkspaceSnapshot({
    mutationConfig: { onSuccess: () => setSaveName('') },
  });
  const isSaving = save.isPending;
  const removeSnapshot = useDeleteWorkspaceSnapshot();
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  const agents = session.agents.slice(0, 4);
  const makeTab = (a: (typeof agents)[0]) => ({
    type: 'agent' as const,
    agentId: a.id,
    label: a.subagentType || (a.depth === 0 ? 'Main' : 'Agent'),
  });

  const presets = [
    {
      id: 'single',
      icon: <Square className="h-3.5 w-3.5" />,
      label: 'Single',
      layout: (): LayoutNode => ({
        type: 'pane',
        id: 'p1',
        tabs: agents[0] ? [makeTab(agents[0])] : [],
        activeTab: 0,
      }),
    },
    {
      id: '2col',
      icon: <Columns2 className="h-3.5 w-3.5" />,
      label: '2 Columns',
      layout: (): LayoutNode | null =>
        agents.length < 2
          ? null
          : {
              type: 'split',
              id: 's1',
              direction: 'horizontal',
              ratio: 0.5,
              children: [
                {
                  type: 'pane',
                  id: 'p1',
                  tabs: [makeTab(agents[0])],
                  activeTab: 0,
                },
                {
                  type: 'pane',
                  id: 'p2',
                  tabs: [makeTab(agents[1])],
                  activeTab: 0,
                },
              ],
            },
    },
    {
      id: '3col',
      icon: <Grid2x2 className="h-3.5 w-3.5" />,
      label: '3 Columns',
      layout: (): LayoutNode | null =>
        agents.length < 3
          ? null
          : {
              type: 'split',
              id: 's1',
              direction: 'horizontal',
              ratio: 0.33,
              children: [
                {
                  type: 'pane',
                  id: 'p1',
                  tabs: [makeTab(agents[0])],
                  activeTab: 0,
                },
                {
                  type: 'split',
                  id: 's2',
                  direction: 'horizontal',
                  ratio: 0.5,
                  children: [
                    {
                      type: 'pane',
                      id: 'p2',
                      tabs: [makeTab(agents[1])],
                      activeTab: 0,
                    },
                    {
                      type: 'pane',
                      id: 'p3',
                      tabs: [makeTab(agents[2])],
                      activeTab: 0,
                    },
                  ],
                },
              ],
            },
    },
    {
      id: 'orch',
      icon: <Rows2 className="h-3.5 w-3.5" />,
      label: 'Orchestrator+',
      layout: (): LayoutNode | null =>
        agents.length < 2
          ? null
          : {
              type: 'split',
              id: 's1',
              direction: 'horizontal',
              ratio: 0.4,
              children: [
                {
                  type: 'pane',
                  id: 'p1',
                  tabs: [makeTab(agents[0])],
                  activeTab: 0,
                },
                {
                  type: 'split',
                  id: 's2',
                  direction: 'vertical',
                  ratio: 0.5,
                  children: [
                    {
                      type: 'pane',
                      id: 'p2',
                      tabs: agents.slice(1).map(makeTab),
                      activeTab: 0,
                    },
                    { type: 'pane', id: 'p3', tabs: [], activeTab: 0 },
                  ],
                },
              ],
            },
    },
  ];

  const named = snapshots.filter((s) => !s.isAutoSave);

  const saveLayout = () => {
    if (!layout || !saveName.trim()) return;
    const snapshot: WorkspaceSnapshot = {
      id: crypto.randomUUID(),
      sessionId,
      savedAt: new Date().toISOString(),
      isAutoSave: false,
      name: saveName.trim(),
      layout,
      paneStates,
      sidebarCollapsed,
      sidebarWidth,
      globalSearchQuery: globalSearchQuery || null,
      activeFilters,
    };
    save.mutate({ snapshot });
  };

  const deleteSnapshot = (id: string) => {
    removeSnapshot.mutate({ sessionId, snapshotId: id });
  };

  const open = () => {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
    }
    setIsOpen(true);
  };

  return (
    <div className="shrink-0">
      <button
        ref={btnRef}
        onClick={isOpen ? () => setIsOpen(false) : open}
        className="flex items-center gap-1 px-2 py-1.5 rounded-md text-xs text-[var(--aw-text-1)] hover:text-white hover:bg-[var(--aw-bg-3)] transition-colors"
      >
        <LayoutDashboard className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Layout</span>
        <ChevronDown className="h-3 w-3 opacity-60" />
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-[90]"
            onClick={() => setIsOpen(false)}
          />
          <div
            className="fixed z-[100] bg-[var(--aw-bg-1)] border border-[var(--aw-bg-3)] rounded-md shadow-xl w-52 py-1"
            style={{ top: pos.top, right: pos.right }}
          >
            <div className="px-3 py-1.5 text-[10px] text-[var(--aw-text-3)] font-medium uppercase tracking-wide">
              Presets
            </div>
            {presets.map((p) => {
              const l = p.layout();
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    if (l) {
                      setLayout(l);
                      setIsOpen(false);
                    }
                  }}
                  disabled={!l}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[var(--aw-text-1)] hover:bg-[var(--aw-bg-2)] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-left"
                >
                  {p.icon} {p.label}
                </button>
              );
            })}

            {named.length > 0 && (
              <>
                <div className="h-px bg-[var(--aw-bg-3)] my-1" />
                <div className="px-3 py-1.5 text-[10px] text-[var(--aw-text-3)] font-medium uppercase tracking-wide">
                  Saved
                </div>
                {named.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center gap-1 px-2 py-1 hover:bg-[var(--aw-bg-2)] group"
                  >
                    <button
                      onClick={() => {
                        setLayout(s.layout);
                        setIsOpen(false);
                      }}
                      className="flex-1 text-left text-xs text-[var(--aw-text-1)] hover:text-white truncate px-1"
                    >
                      {s.name}
                    </button>
                    <button
                      onClick={() => deleteSnapshot(s.id)}
                      aria-label={`Delete layout ${s.name}`}
                      className="opacity-0 group-hover:opacity-100 text-[var(--aw-text-3)] hover:text-red-400 transition-all p-0.5 rounded"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </>
            )}

            <div className="h-px bg-[var(--aw-bg-3)] my-1" />
            <div className="px-2 py-1.5">
              <div className="flex items-center gap-1">
                <input
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveLayout();
                  }}
                  placeholder="Save current layout…"
                  className="flex-1 text-xs bg-[var(--aw-bg-0)] border border-[var(--aw-bg-3)] rounded px-2 py-1 text-[var(--aw-text-0)] placeholder-[var(--aw-text-4)] outline-none focus:border-[var(--aw-blue)]/50"
                />
                <button
                  onClick={saveLayout}
                  disabled={isSaving || !saveName.trim()}
                  aria-label="Save layout"
                  className="text-xs px-2 py-1 rounded bg-[var(--aw-blue)]/15 text-[var(--aw-blue)] hover:bg-[var(--aw-blue)]/25 disabled:opacity-40 transition-colors shrink-0"
                >
                  {isSaving ? '…' : <Save className="h-3 w-3" />}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
