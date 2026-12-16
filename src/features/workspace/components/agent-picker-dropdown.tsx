'use client';

import { useState, useRef, useEffect } from 'react';
import { Search } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspace-store';
import { useSessionStore } from '@/store/session-store';
import { getAgentDisplay, getStatusDisplay } from '@/lib/agent-display';
import type { PaneTab } from '@/types/workspace';

export function AgentPickerDropdown({
  paneId,
  existingTabs,
  onClose,
}: {
  paneId: string;
  existingTabs: PaneTab[];
  onClose: () => void;
}) {
  const { addTabToPane } = useWorkspaceStore();
  const { session } = useSessionStore();
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Agents not already open in this pane
  const openAgentIds = new Set(
    existingTabs
      .filter((t) => t.type === 'agent')
      .map((t) => (t as { agentId: string }).agentId),
  );
  const available = (session?.agents ?? []).filter(
    (a) => !openAgentIds.has(a.id),
  );

  const filtered = search.trim()
    ? available.filter((a) => {
        const { name } = getAgentDisplay(a);
        return (
          name.toLowerCase().includes(search.toLowerCase()) ||
          (a.subagentType || '').toLowerCase().includes(search.toLowerCase())
        );
      })
    : available;

  const addAgent = (agentId: string, label: string) => {
    addTabToPane(paneId, { type: 'agent', agentId, label });
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute left-0 top-full z-50 mt-0.5 bg-[var(--aw-bg-1)] border border-[var(--aw-bg-3)] rounded-md shadow-xl w-64">
        <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--aw-bg-2)]">
          <Search className="h-3 w-3 text-[var(--aw-text-4)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents…"
            className="flex-1 text-xs bg-transparent text-[var(--aw-text-0)] placeholder-[var(--aw-text-4)] outline-none"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
          />
        </div>
        <div className="max-h-52 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-xs text-[var(--aw-text-3)] text-center">
              {available.length === 0
                ? 'All agents are already open'
                : 'No matching agents'}
            </div>
          ) : (
            filtered.map((agent) => {
              const { shortName, color, initials } = getAgentDisplay(agent);
              return (
                <button
                  key={agent.id}
                  onClick={() => addAgent(agent.id, shortName)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-[var(--aw-bg-2)] transition-colors text-left"
                >
                  <div
                    className="w-5 h-5 rounded flex items-center justify-center text-[8px] font-bold shrink-0 border"
                    style={{
                      backgroundColor: color.bg,
                      color: color.text,
                      borderColor: color.border,
                    }}
                  >
                    {initials.slice(0, 2)}
                  </div>
                  <span className="text-xs text-[var(--aw-text-1)] truncate flex-1">
                    {shortName}
                  </span>
                  {(() => {
                    const st = getStatusDisplay(agent);
                    return (
                      <span
                        className="text-[8px] px-1 rounded shrink-0"
                        style={{
                          color: st.hex,
                          backgroundColor: `${st.hex}1a`,
                        }}
                        title={st.title}
                      >
                        {st.label[0].toUpperCase()}
                      </span>
                    );
                  })()}
                </button>
              );
            })
          )}
        </div>
        <div className="border-t border-[var(--aw-bg-2)] px-2 py-1 flex flex-wrap gap-1">
          {(
            [
              { type: 'timeline' as const, label: 'Timeline' },
              { type: 'artifacts' as const, label: 'Files' },
              { type: 'search' as const, label: 'Search' },
              { type: 'context-flow' as const, label: 'Flow' },
              { type: 'workflow' as const, label: 'Workflow' },
              { type: 'analytics' as const, label: 'Analytics' },
            ] as const
          ).map(({ type, label }) => (
            <button
              key={type}
              onClick={() => {
                addTabToPane(paneId, { type, label });
                onClose();
              }}
              className="flex-1 text-[10px] py-1 rounded text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] hover:bg-[var(--aw-bg-2)] transition-colors min-w-[40px]"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
