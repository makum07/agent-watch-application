'use client';

import { useState } from 'react';
import { X, Plus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/store/workspace-store';
import { useSessionStore } from '@/store/session-store';
import type { PaneTab } from '@/types/workspace';
import type { RenderTab } from '../types/render-tab';
import { SplitButton } from './split-button';
import { AgentPickerDropdown } from './agent-picker-dropdown';

interface PaneProps {
  paneId: string;
  tabs: PaneTab[];
  activeTab: number;
  sessionId: string;
  renderTab: RenderTab;
}

export function Pane({
  paneId,
  tabs,
  activeTab,
  sessionId,
  renderTab,
}: PaneProps) {
  const {
    setActiveTab,
    closeTab,
    closePane,
    setFocusedPane,
    focusedPaneId,
    splitPane,
    addTabToPane,
  } = useWorkspaceStore();
  const isFocused = focusedPaneId === paneId;
  const [showPicker, setShowPicker] = useState(false);

  const currentTab = tabs[activeTab];

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const tabMove = e.dataTransfer.getData('application/x-aw-tab');
    if (tabMove) {
      try {
        const { paneId: fromPaneId, index } = JSON.parse(tabMove);
        if (fromPaneId && typeof index === 'number') {
          useWorkspaceStore.getState().moveTab(fromPaneId, index, paneId);
        }
      } catch {
        /* malformed drag payload — ignore */
      }
      return;
    }
    const agentId = e.dataTransfer.getData('agentId');
    const agentLabel = e.dataTransfer.getData('agentLabel');
    if (!agentId) return;
    const tab: PaneTab = {
      type: 'agent',
      agentId,
      label: agentLabel || 'Agent',
    };
    useWorkspaceStore.getState().addTabToPane(paneId, tab);
    setFocusedPane(paneId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  if (tabs.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col h-full border border-[var(--aw-bg-3)] rounded-sm bg-[var(--aw-bg-0)]',
          isFocused && 'border-[var(--aw-blue)]/50',
        )}
        onClick={() => setFocusedPane(paneId)}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        <div className="flex items-center justify-center h-full text-[var(--aw-text-3)] text-sm flex-col gap-3">
          <Plus className="h-8 w-8 opacity-20" />
          <span className="text-xs opacity-50">Drop an agent here</span>
          <div className="flex gap-2">
            <button
              onClick={() => {
                const store = useWorkspaceStore.getState();
                const session = useSessionStore.getState().session;
                if (session?.agents[0]) {
                  const a = session.agents[0];
                  store.addTabToPane(paneId, {
                    type: 'agent',
                    agentId: a.id,
                    label: a.subagentType || 'Agent',
                  });
                }
              }}
              className="text-xs text-[var(--aw-blue)] hover:underline"
            >
              Open first agent
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col h-full border border-[var(--aw-bg-3)] rounded-sm overflow-hidden',
        isFocused ? 'border-[var(--aw-blue)]/50' : 'border-[var(--aw-bg-3)]',
      )}
      onClick={() => setFocusedPane(paneId)}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {/* Tab bar — shown when multiple tabs */}
      {tabs.length > 1 && (
        <div className="flex items-center bg-[var(--aw-bg-0)] border-b border-[var(--aw-bg-2)] overflow-x-auto shrink-0 relative">
          {tabs.map((tab, i) => (
            <div
              key={`${tab.type}-${i}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(
                  'application/x-aw-tab',
                  JSON.stringify({ paneId, index: i }),
                );
                e.dataTransfer.effectAllowed = 'move';
              }}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer border-r border-[var(--aw-bg-2)] shrink-0 max-w-[140px]',
                i === activeTab
                  ? 'bg-[var(--aw-bg-1)] text-[var(--aw-text-0)] border-b-0'
                  : 'text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] hover:bg-[var(--aw-bg-1)]',
              )}
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab(paneId, i);
              }}
            >
              <span className="truncate">{tab.label}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(paneId, i);
                }}
                className="hover:text-[var(--aw-text-0)] opacity-50 hover:opacity-100 shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {/* Add tab button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowPicker((p) => !p);
            }}
            className="p-1.5 text-[var(--aw-text-4)] hover:text-[var(--aw-text-1)] hover:bg-[var(--aw-bg-1)] transition-colors border-r border-[var(--aw-bg-2)] shrink-0"
            title="Add tab"
          >
            <Plus className="h-3 w-3" />
          </button>
          <div className="ml-auto flex items-center gap-1 px-2">
            <button
              onClick={() => {
                const searchIdx = tabs.findIndex((t) => t.type === 'search');
                if (searchIdx >= 0) {
                  setActiveTab(paneId, searchIdx);
                } else {
                  addTabToPane(paneId, {
                    type: 'search' as const,
                    label: 'Search',
                  });
                }
              }}
              className="text-[var(--aw-text-1)] hover:text-[var(--aw-text-0)] p-1 rounded hover:bg-[var(--aw-bg-2)]"
              title="Search agents"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
            <SplitButton paneId={paneId} tabs={tabs} activeTab={activeTab} />
            <button
              onClick={() => closePane(paneId)}
              className="text-[var(--aw-text-1)] hover:text-[var(--aw-text-0)] p-1 rounded hover:bg-[var(--aw-bg-2)]"
              title="Close pane"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {/* Agent picker dropdown */}
          {showPicker && (
            <AgentPickerDropdown
              paneId={paneId}
              existingTabs={tabs}
              onClose={() => setShowPicker(false)}
            />
          )}
        </div>
      )}

      {/* Single tab — no tab bar, but show close + split in the agent view header area */}
      <div className="flex-1 overflow-hidden min-h-0 min-w-0">
        {currentTab &&
          (currentTab.type === 'agent' && !currentTab.agentId ? (
            <EmptyAgentSlot />
          ) : (
            renderTab(currentTab, {
              sessionId,
              paneId,
              isSingleTab: tabs.length === 1,
            })
          ))}
      </div>
    </div>
  );
}

function EmptyAgentSlot() {
  return (
    <div className="flex items-center justify-center h-full flex-col gap-3 text-[var(--aw-text-3)]">
      <div className="text-4xl opacity-20">⊞</div>
      <p className="text-xs">Drop an agent here from the sidebar</p>
    </div>
  );
}
