'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useWorkspaceStore } from '@/store/workspace-store';
import { useSession } from '../hooks/use-session';
import { useWorkspacePersistence } from '../hooks/use-workspace-persistence';
import type { RenderTab } from '../types/render-tab';
import { LayoutMenu } from './layout-menu';
import { ResumeChoiceDialog } from './resume-choice-dialog';
import { ReviewPanelFrame } from './review-panel-frame';
import { WorkspaceShell } from './workspace-shell';
import { Loader2, Layers, Home, MessageSquare, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import type { PanelImperativeHandle } from 'react-resizable-panels';
import type { Session } from '@/types/session';
import { cn } from '@/lib/utils';

// Below this content-area width, the Review panel floats over the workspace
// instead of pushing it — otherwise three columns get unusably cramped.
const REVIEW_OVERLAY_BELOW = 900;

type WorkspaceViewProps = {
  sessionId: string;
  /** Renders each tab's content; the route maps tab types to feature views. */
  renderTab: RenderTab;
  /** The agent sidebar; it gets the sidebar panel so it can collapse and expand it. */
  renderSidebar: (
    panelRef: React.RefObject<PanelImperativeHandle | null>,
  ) => React.ReactNode;
  /** Controls shown next to the session name (the pin toggle). */
  headerActions?: React.ReactNode;
  /** The review panel the header's Review button opens on the right. */
  review: {
    isOpen: boolean;
    count: number;
    onToggle: () => void;
    panel: React.ReactNode;
  };
  /** Called when the view opens a different session, to reset per-session state. */
  onSessionChange?: () => void;
};

/** The session workspace: agent sidebar, header, pane layout and the review panel. */
export function WorkspaceView({
  sessionId: id,
  renderTab,
  renderSidebar,
  headerActions,
  review,
  onSessionChange,
}: WorkspaceViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const openTab = searchParams.get('open');
  const { session, isLoading, error, reload } = useSession(id);
  const {
    setSessionId,
    setLayout,
    setSidebarCollapsed,
    incrementRefreshToken,
  } = useWorkspaceStore();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const sidebarPanelRef = usePanelRef();
  const sidebarCollapsedRef = useRef(false);
  const { restoreSnapshot } = useWorkspacePersistence(id);
  const [initialized, setInitialized] = useState(false);
  const [showResumeChoice, setShowResumeChoice] = useState(false);

  // Track the content area's width so the Review panel can float (overlay) when narrow
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentWidth, setContentWidth] = useState(0);
  useEffect(() => {
    const el = contentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setContentWidth(e.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setSessionId(id);
    setLayout(null);
    onSessionChange?.();
  }, [id]);

  useEffect(() => {
    if (!session || initialized) return;

    restoreSnapshot().then((snapshot) => {
      setInitialized(true);
      const rootAgent =
        session.agents?.find((a) => a.parentId === null) ?? session.agents?.[0];

      // If ?open=timeline|analytics, skip resume dialog and open that tab directly
      if (openTab && (openTab === 'timeline' || openTab === 'analytics')) {
        const tabLabels: Record<string, string> = {
          timeline: 'Timeline',
          analytics: 'Analytics',
        };
        setLayout({
          type: 'pane',
          id: 'main',
          tabs: [
            {
              type: openTab as 'timeline' | 'analytics',
              label: tabLabels[openTab],
            },
          ],
          activeTab: 0,
        });
        return;
      }

      if (snapshot?.layout) {
        // Restored saved workspace — show resume choice if there's a meaningful layout
        setShowResumeChoice(true);
        // But also set the restored layout so it's ready
        setLayout(snapshot.layout);
        // Sync the actual resizable panel to the restored collapse state (after
        // it mounts) so the store + panel never disagree. Default to expanded.
        requestAnimationFrame(() => {
          const panel = sidebarPanelRef.current;
          if (!panel) return;
          if (snapshot.sidebarCollapsed) panel.collapse();
          else panel.expand();
        });
      } else if (rootAgent) {
        // No saved layout — open with root agent
        setLayout({
          type: 'pane',
          id: 'main',
          tabs: [
            {
              type: 'agent',
              agentId: rootAgent.id,
              label:
                rootAgent.description?.slice(0, 30) ||
                rootAgent.subagentType ||
                'Orchestrator',
            },
          ],
          activeTab: 0,
        });
      }
    });
  }, [session?.id]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
          <span className="text-sm">Loading session…</span>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center text-muted-foreground">
          <Layers className="h-8 w-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">{error || 'Session not found'}</p>
          <Link
            href="/"
            className="text-xs text-primary mt-2 block hover:underline"
          >
            ← Back to dashboard
          </Link>
        </div>
      </div>
    );
  }

  const projectName =
    session.project.split(/[/\\]/).filter(Boolean).pop() || 'Session';

  return (
    <div className="relative h-screen bg-background overflow-hidden">
      {showResumeChoice && (
        <ResumeChoiceDialog
          projectName={projectName}
          totalAgents={session.totalAgents}
          onResume={() => setShowResumeChoice(false)}
          onOpenView={(view) => {
            setShowResumeChoice(false);
            router.push(`/session/${id}/${view}`);
          }}
          onStartFresh={() => {
            const rootAgent =
              session.agents?.find((a) => a.parentId === null) ??
              session.agents?.[0];
            if (rootAgent) {
              setLayout({
                type: 'pane',
                id: 'main-fresh',
                tabs: [
                  {
                    type: 'agent',
                    agentId: rootAgent.id,
                    label: rootAgent.subagentType || 'Orchestrator',
                  },
                ],
                activeTab: 0,
              });
            }
            setShowResumeChoice(false);
          }}
        />
      )}

      <Group
        orientation="horizontal"
        className="h-full"
        style={{ display: 'flex', height: '100%' }}
      >
        {/* Sidebar panel — resizable, collapsible to 40px icon strip */}
        <Panel
          id="sidebar-panel"
          panelRef={sidebarPanelRef}
          defaultSize={256}
          minSize={256}
          maxSize={600}
          collapsible
          collapsedSize={40}
          onResize={(size) => {
            const collapsed = size.inPixels <= 44;
            if (collapsed !== sidebarCollapsedRef.current) {
              sidebarCollapsedRef.current = collapsed;
              setSidebarCollapsed(collapsed);
            }
          }}
        >
          {renderSidebar(sidebarPanelRef)}
        </Panel>

        <Separator className="shrink-0 bg-[var(--aw-bg-3)] hover:bg-[var(--aw-blue)]/50 cursor-col-resize transition-colors data-[orientation=horizontal]:w-1" />

        {/* Main content panel */}
        <Panel id="main-panel" minSize={300}>
          <div className="flex flex-col h-full overflow-hidden">
            {/* Workspace header — never wraps; breadcrumb truncates first, controls stay on one line */}
            <div className="flex items-center gap-3 px-3 h-12 border-b border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)] shrink-0 overflow-x-auto overflow-y-hidden">
              {/* Breadcrumb cluster — shrinks/truncates before the controls do */}
              <div className="flex items-center gap-2 min-w-0 shrink">
                <Link
                  href="/"
                  title="Back to dashboard"
                  className="flex items-center shrink-0 text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] transition-colors"
                >
                  <Home className="h-4 w-4" />
                </Link>
                <span className="text-[var(--aw-text-4)] shrink-0">/</span>
                <Link
                  href={`/?project=${encodeURIComponent(session.project)}`}
                  title={`Back to ${projectName}`}
                  className="text-sm font-semibold text-[var(--aw-text-0)] truncate min-w-[3ch] hover:text-[var(--aw-blue)] transition-colors"
                >
                  {projectName}
                </Link>
                <div className="flex items-center gap-1 ml-1 text-[11px] text-[var(--aw-text-3)] shrink-0 hidden lg:flex whitespace-nowrap">
                  <span>
                    {session.totalAgents} agent
                    {session.totalAgents !== 1 ? 's' : ''}
                  </span>
                  <span>·</span>
                  <span className="font-mono">{id.slice(0, 8)}…</span>
                </div>
                {headerActions}
              </div>
              <div className="flex-1 min-w-2" />
              {/* Controls cluster — fixed, never compresses */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={async () => {
                    setIsRefreshing(true);
                    reload();
                    incrementRefreshToken();
                    setTimeout(() => setIsRefreshing(false), 800);
                  }}
                  title="Refresh session data"
                  className="flex items-center gap-1 p-1.5 rounded-md text-[var(--aw-text-1)] hover:text-white hover:bg-[var(--aw-bg-3)] transition-colors shrink-0"
                >
                  <RefreshCw
                    className={cn(
                      'h-3.5 w-3.5',
                      isRefreshing && 'animate-spin',
                    )}
                  />
                </button>
                <LayoutMenu
                  session={session}
                  setLayout={setLayout}
                  sessionId={id}
                />
                <div className="flex items-center gap-1.5 border-l border-[var(--aw-bg-3)] pl-1.5">
                  <button
                    onClick={review.onToggle}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs transition-colors whitespace-nowrap ${
                      review.isOpen
                        ? 'bg-[var(--aw-blue)]/15 text-[var(--aw-blue)] border border-[var(--aw-blue)]/30'
                        : 'text-[var(--aw-text-1)] hover:text-white hover:bg-[var(--aw-bg-2)]'
                    }`}
                    title="Feedback Review"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">Review</span>
                    {review.count > 0 && (
                      <span
                        className={`text-[10px] px-1 rounded-full font-medium ${review.isOpen ? 'bg-[var(--aw-blue)]/30 text-[var(--aw-blue)]' : 'bg-[var(--aw-bg-2)] text-[var(--aw-text-2)]'}`}
                      >
                        {review.count}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>
            <div
              ref={contentRef}
              className="flex-1 overflow-hidden relative flex"
            >
              <div className="flex-1 overflow-hidden min-w-0">
                <WorkspaceShell sessionId={id} renderTab={renderTab} />
              </div>
              {review.isOpen && (
                <ReviewPanelFrame contentWidth={contentWidth}>
                  {review.panel}
                </ReviewPanelFrame>
              )}
            </div>
          </div>
        </Panel>
      </Group>
    </div>
  );
}
