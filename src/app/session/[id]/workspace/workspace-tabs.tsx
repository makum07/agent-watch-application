'use client';

import { AgentView } from '@/features/agents/components/agent-view';
import { ArtifactPaneView } from '@/features/agents/components/artifact-pane-view';
import { ComparisonView } from '@/features/agents/components/comparison-view';
import { ExecutionAnalysis } from '@/features/execution-analysis/components/execution-analysis';
import { useCreateFeedback } from '@/features/feedback/api/create-feedback';
import { useFeedback } from '@/features/feedback/api/get-feedback';
import { FeedbackTab } from '@/features/feedback/components/feedback-tab';
import { AgentHierarchyGraph } from '@/features/session-analytics/components/agent-hierarchy-graph';
import { AnalyticsDashboard } from '@/features/session-analytics/components/analytics-dashboard';
import { ContextFlow } from '@/features/session-analytics/components/context-flow';
import { CrossAgentSearch } from '@/features/session-analytics/components/cross-agent-search';
import { ExecutionTimeline } from '@/features/session-analytics/components/execution-timeline';
import { SessionArtifactsPane } from '@/features/session-analytics/components/session-artifacts-pane';
import type { RenderTab } from '@/features/workspace/types/render-tab';
import { useWorkspaceStore } from '@/store/workspace-store';

/** Maps each workspace tab type to the feature view that shows it. */
export const renderWorkspaceTab: RenderTab = (
  tab,
  { sessionId, paneId, isSingleTab },
) => {
  if (tab.type === 'agent') {
    return (
      <AgentViewWithFeedback
        sessionId={sessionId}
        agentId={tab.agentId}
        activeSubTab={tab.activeSubTab || 'conversation'}
        paneId={paneId}
        isSingleTab={isSingleTab}
        onSubTabChange={(subTab) =>
          useWorkspaceStore
            .getState()
            .setAgentSubTab(paneId, tab.agentId, subTab)
        }
      />
    );
  }
  // Execution timeline
  if (tab.type === 'timeline') {
    return (
      <ExecutionTimeline
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
      />
    );
  }

  // Agent hierarchy graph
  if (tab.type === 'graph') {
    return (
      <AgentHierarchyGraph
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
      />
    );
  }

  // Session-wide artifact explorer
  if (tab.type === 'artifacts') {
    return (
      <SessionArtifactsPane
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
      />
    );
  }

  // Artifact content pane
  if (tab.type === 'artifact-content') {
    return <ArtifactPaneView artifactId={tab.artifactId} />;
  }

  // Cross-agent search
  if (tab.type === 'search') {
    return (
      <CrossAgentSearch
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
      />
    );
  }

  // Context flow view
  if (tab.type === 'context-flow') {
    return (
      <ContextFlow
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
      />
    );
  }

  // Agent comparison
  if (tab.type === 'comparison') {
    return (
      <ComparisonView
        sessionId={sessionId}
        agentAId={tab.agentAId}
        agentBId={tab.agentBId}
        paneId={paneId}
      />
    );
  }

  // Workflow visualization
  if (tab.type === 'workflow') {
    return (
      <AgentHierarchyGraph
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
        showWorkflowPhases
      />
    );
  }

  // Analytics dashboard
  if (tab.type === 'analytics') {
    return (
      <AnalyticsDashboard
        sessionId={sessionId}
        paneId={paneId}
        isSingleTab={isSingleTab}
        executionAnalysis={
          <ExecutionAnalysisWithFeedback sessionId={sessionId} />
        }
      />
    );
  }

  return (
    <div className="flex items-center justify-center h-full text-[var(--aw-text-3)] text-sm">
      {tab.type} view
    </div>
  );
};

// The workspace puts features together: the agent view and the execution
// analysis panel get feedback from the feedback feature through props.

function AgentViewWithFeedback(props: React.ComponentProps<typeof AgentView>) {
  const { data: items = [] } = useFeedback({ sessionId: props.sessionId });
  return (
    <AgentView
      {...props}
      feedbackCount={items.filter((i) => i.agentId === props.agentId).length}
      feedbackTab={
        <FeedbackTab sessionId={props.sessionId} agentId={props.agentId} />
      }
    />
  );
}

function ExecutionAnalysisWithFeedback({ sessionId }: { sessionId: string }) {
  const createFeedback = useCreateFeedback();
  return (
    <ExecutionAnalysis
      sessionId={sessionId}
      onAddFeedback={async ({ sessionId: sid, ...data }) => {
        try {
          await createFeedback.mutateAsync({ sessionId: sid, data });
          return true;
        } catch {
          return false;
        }
      }}
    />
  );
}
