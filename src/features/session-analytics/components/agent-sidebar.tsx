'use client';

import { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Users,
  GripVertical,
  Clock,
  Zap,
  Files,
  Activity,
  GitFork,
  Network,
  List,
  BarChart3,
} from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useWorkspaceStore } from '@/store/workspace-store';
import { useSessionStore } from '@/store/session-store';
import { cn, formatTokens, formatDuration } from '@/lib/utils';
import { getAgentDisplay } from '@/lib/agent-display';
import { ExportHierarchyMenu } from './export-hierarchy-menu';
import type { Agent } from '@/types/session';
import type { PaneTab } from '@/types/workspace';
import type { PanelImperativeHandle } from 'react-resizable-panels';
import { TreeNode } from './agent-tree-row';
import { AgentRow } from './agent-row';
import { timelineAgents } from '../utils/agent-tree';
import { getFirstPaneId } from '@/lib/workspace-utils';

type ViewMode = 'tree' | 'timeline';

type QuickLinkType = 'timeline' | 'artifacts' | 'context-flow' | 'analytics';

interface AgentSidebarProps {
  sessionId: string;
  panelRef?: React.RefObject<PanelImperativeHandle | null>;
}

const TAB_LABELS: Record<QuickLinkType, string> = {
  timeline: 'Timeline',
  artifacts: 'Session Files',
  'context-flow': 'Context Flow',
  analytics: 'Analytics',
};

const QUICK_LINKS: {
  type: QuickLinkType;
  label: string;
  icon: React.ReactNode;
}[] = [
  {
    type: 'timeline',
    label: 'Timeline',
    icon: <Activity className="h-3.5 w-3.5 text-[var(--aw-blue)]" />,
  },
  {
    type: 'artifacts',
    label: 'Files',
    icon: <Files className="h-3.5 w-3.5 text-[var(--aw-orange)]" />,
  },
  {
    type: 'context-flow',
    label: 'Flow',
    icon: <GitFork className="h-3.5 w-3.5 text-[var(--aw-green-bright)]" />,
  },
  {
    type: 'analytics',
    label: 'Analytics',
    icon: <BarChart3 className="h-3.5 w-3.5 text-[var(--aw-pink)]" />,
  },
];

export function AgentSidebar({ sessionId, panelRef }: AgentSidebarProps) {
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    addTabToPane,
    setLayout,
    focusedPaneId,
    layout,
  } = useWorkspaceStore();
  const { session, agentMap } = useSessionStore();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('tree');
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());

  const orchestrator = session?.agents.find((a) => a.type === 'orchestrator');
  const timeline = session ? timelineAgents(session.agents) : [];

  const maxDepth = useMemo(() => {
    if (!session) return 0;
    return Math.max(...session.agents.map((a) => a.depth));
  }, [session]);

  const toggleNode = (agentId: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(agentId)) next.delete(agentId);
      else next.add(agentId);
      return next;
    });
  };

  const openAgent = (agent: Agent) => {
    const { shortName } = getAgentDisplay(agent);
    const tab: PaneTab = { type: 'agent', agentId: agent.id, label: shortName };
    if (focusedPaneId && layout) addTabToPane(focusedPaneId, tab);
    else if (layout) addTabToPane(getFirstPaneId(layout)!, tab);
    else setLayout({ type: 'pane', id: 'main', tabs: [tab], activeTab: 0 });
  };

  const matchSearch = (agent: Agent) => {
    if (!search) return true;
    const { name } = getAgentDisplay(agent);
    return (
      name.toLowerCase().includes(search.toLowerCase()) ||
      (agent.description || '').toLowerCase().includes(search.toLowerCase())
    );
  };

  const hasSearch = !!search.trim();

  const openQuickTab = (type: QuickLinkType, label: string) => {
    const store = useWorkspaceStore.getState();
    const tab: PaneTab = { type, label } as PaneTab;
    if (store.focusedPaneId && store.layout)
      store.addTabToPane(store.focusedPaneId, tab);
    else if (store.layout)
      store.addTabToPane(getFirstPaneId(store.layout)!, tab);
    else
      store.setLayout({ type: 'pane', id: 'main', tabs: [tab], activeTab: 0 });
  };

  if (sidebarCollapsed) {
    return (
      <div className="flex flex-col items-center w-full h-full border-r border-sidebar-border bg-sidebar">
        <button
          onClick={() => {
            panelRef?.current?.expand();
            setSidebarCollapsed(false);
          }}
          className="mt-3 p-1.5 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent rounded-md transition-colors"
          title="Expand sidebar"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <div
          className="mt-4 flex flex-col items-center gap-1 text-sidebar-foreground/70"
          title={`${session?.totalAgents ?? 0} agents`}
        >
          <Users className="h-4 w-4" />
          <span className="text-[10px] font-semibold leading-none">
            {session?.totalAgents ?? 0}
          </span>
        </div>

        <div className="mt-4 w-6 border-t border-sidebar-border shrink-0" />

        <div className="mt-3 flex flex-col items-center gap-1">
          {QUICK_LINKS.map(({ type, label, icon }) => (
            <button
              key={type}
              onClick={() => openQuickTab(type, TAB_LABELS[type])}
              title={`Open ${label}`}
              className="p-1.5 rounded-md text-sidebar-foreground/70 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors"
            >
              {icon}
            </button>
          ))}
        </div>

        <div className="flex-1" />
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full h-full border-r border-sidebar-border bg-sidebar overflow-hidden">
      {/* Session info header */}
      {session && (
        <div className="px-3 pt-3 pb-2 border-b border-sidebar-border">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-sidebar-foreground truncate">
              {session.project
                .split(/[/\\]/)
                .filter(Boolean)
                .slice(-2)
                .join('/')}
            </span>
            <button
              onClick={() => panelRef?.current?.collapse()}
              className="text-sidebar-foreground/80 hover:text-sidebar-foreground p-0.5 rounded shrink-0"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-sidebar-foreground/80">
            <span className="flex items-center gap-1">
              <Users className="h-3 w-3" />
              {session.totalAgents}
            </span>
            <span className="flex items-center gap-1">
              <Zap className="h-3 w-3" />
              {formatTokens(session.totalTokens)}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatDuration(session.duration.wallClock)}
            </span>
          </div>
          {maxDepth > 1 && (
            <div className="flex items-center gap-1 mt-1.5 text-[10px] text-sidebar-foreground/40">
              <Network className="h-3 w-3" />
              <span>{maxDepth} levels deep</span>
            </div>
          )}
        </div>
      )}

      {/* View toggle */}
      <div className="px-2 py-2 border-b border-sidebar-border space-y-1.5">
        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5 p-0.5 rounded bg-sidebar-accent/30 border border-sidebar-border flex-1 min-w-0">
            <button
              onClick={() => setViewMode('tree')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium transition-colors',
                viewMode === 'tree'
                  ? 'bg-sidebar-accent text-sidebar-foreground shadow-sm'
                  : 'text-sidebar-foreground/40 hover:text-sidebar-foreground/80',
              )}
            >
              <Network className="h-3 w-3" />
              Tree
            </button>
            <button
              onClick={() => setViewMode('timeline')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium transition-colors',
                viewMode === 'timeline'
                  ? 'bg-sidebar-accent text-sidebar-foreground shadow-sm'
                  : 'text-sidebar-foreground/40 hover:text-sidebar-foreground/80',
              )}
              title="Subagents in start-time order"
            >
              <List className="h-3 w-3" />
              Sequence
            </button>
          </div>
          <ExportHierarchyMenu
            rootAgent={orchestrator ?? session?.agents[0]}
            agentMap={agentMap}
            collapsedNodes={collapsedNodes}
            title={
              session?.project.split(/[/\\]/).filter(Boolean).slice(-1)[0] ||
              'Session'
            }
          />
        </div>
      </div>

      {/* Force the Radix viewport's inner wrapper to block (it defaults to display:table,
          which shrink-to-fits the widest row and overflows the fixed-width sidebar). */}
      <ScrollArea className="flex-1 [&_[data-radix-scroll-area-viewport]>div]:!block">
        <div className="py-1">
          {/* When searching, show flat filtered list with parent attribution */}
          {hasSearch ? (
            session?.agents
              .filter((a) => matchSearch(a))
              .map((agent) => (
                <AgentRow
                  key={agent.id}
                  agent={agent}
                  onOpen={openAgent}
                  isOrchestrator={agent.type === 'orchestrator'}
                  depth={0}
                  agentMap={agentMap}
                  showParentLabel
                />
              ))
          ) : viewMode === 'tree' ? (
            /* Tree view: recursive hierarchy */
            orchestrator && (
              <TreeNode
                agent={orchestrator}
                agentMap={agentMap}
                onOpen={openAgent}
                collapsedNodes={collapsedNodes}
                toggleNode={toggleNode}
                depth={0}
                isLast
                parentLineDepths={[]}
              />
            )
          ) : (
            /* Sequence view: orchestrator + subagents in start-time order, with parent attribution */
            <>
              {orchestrator && (
                <AgentRow
                  agent={orchestrator}
                  onOpen={openAgent}
                  isOrchestrator
                  agentMap={agentMap}
                />
              )}
              {timeline.map((agent) => (
                <AgentRow
                  key={agent.id}
                  agent={agent}
                  onOpen={openAgent}
                  depth={Math.max(1, agent.depth)}
                  agentMap={agentMap}
                  showParentLabel
                />
              ))}
            </>
          )}

          {session?.agents.length === 0 && (
            <div className="px-3 py-4 text-xs text-sidebar-foreground/30 text-center">
              Loading agents…
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Session-level views */}
      <div className="px-2 py-1.5 border-t border-sidebar-border flex flex-wrap gap-1">
        {QUICK_LINKS.map(({ type, label, icon }) => (
          <button
            key={type}
            onClick={() => openQuickTab(type, TAB_LABELS[type])}
            className="flex-1 flex items-center justify-center gap-1 px-1 py-1.5 rounded text-[10px] text-sidebar-foreground/80 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-colors min-w-[44px]"
            title={`Open ${label}`}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Drag hint */}
      <div className="px-3 py-2 border-t border-sidebar-border">
        <div className="flex items-center gap-1.5 text-[10px] text-sidebar-foreground/40">
          <GripVertical className="h-3 w-3" />
          Drag into panes · click to open
        </div>
      </div>
    </div>
  );
}
