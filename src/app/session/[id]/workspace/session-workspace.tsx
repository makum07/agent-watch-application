'use client';

import { useFeedback } from '@/features/feedback/api/get-feedback';
import { FeedbackPanel } from '@/features/feedback/components/feedback-panel';
import { useImprovementRunStore } from '@/features/feedback/stores/improvement-run-store';
import { AgentSidebar } from '@/features/session-analytics/components/agent-sidebar';
import { SessionPinToggle } from '@/features/sessions/components/session-pin-toggle';
import { WorkspaceView } from '@/features/workspace/components/workspace-view';
import { renderWorkspaceTab } from './workspace-tabs';

/** Puts the session's features into the workspace: sidebar, pin, tab views and feedback review. */
export function SessionWorkspace({ sessionId }: { sessionId: string }) {
  const { isPanelOpen, setPanelOpen, clearStream } = useImprovementRunStore();
  const { data: items = [] } = useFeedback({ sessionId });

  return (
    <WorkspaceView
      sessionId={sessionId}
      renderTab={renderWorkspaceTab}
      renderSidebar={(panelRef) => (
        <AgentSidebar sessionId={sessionId} panelRef={panelRef} />
      )}
      headerActions={<SessionPinToggle sessionId={sessionId} />}
      review={{
        isOpen: isPanelOpen,
        count: items.length,
        onToggle: () => setPanelOpen(!isPanelOpen),
        panel: (
          <FeedbackPanel
            sessionId={sessionId}
            onClose={() => setPanelOpen(false)}
          />
        ),
      }}
      onSessionChange={() => {
        // A new session starts with an empty improvement log and the review panel closed.
        clearStream();
        setPanelOpen(false);
      }}
    />
  );
}
