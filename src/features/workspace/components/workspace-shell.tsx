'use client';

import { Group, Panel, Separator } from 'react-resizable-panels';
import { GripVertical } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspace-store';
import { Pane } from './pane';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LayoutNode } from '@/types/workspace';
import type { RenderTab } from '../types/render-tab';

interface WorkspaceShellProps {
  sessionId: string;
  renderTab: RenderTab;
}

/** The pane layout: splits, resize handles and tabs; each tab's content comes from renderTab. */
export function WorkspaceShell({ sessionId, renderTab }: WorkspaceShellProps) {
  const { layout } = useWorkspaceStore();

  if (!layout) {
    const handleDrop = (e: React.DragEvent) => {
      e.preventDefault();
      const agentId = e.dataTransfer.getData('agentId');
      const agentLabel = e.dataTransfer.getData('agentLabel');
      if (!agentId) return;
      useWorkspaceStore.getState().setLayout({
        type: 'pane',
        id: 'main',
        tabs: [{ type: 'agent', agentId, label: agentLabel || 'Agent' }],
        activeTab: 0,
      });
    };
    return (
      <div
        className="flex items-center justify-center h-full text-muted-foreground flex-col gap-3"
        onDrop={handleDrop}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        }}
      >
        <Plus className="h-8 w-8 opacity-20" />
        <p className="text-sm opacity-50">
          Drag agents from the sidebar to create panes
        </p>
      </div>
    );
  }

  return (
    <div className="h-full p-1 overflow-hidden">
      {renderRoot(layout, sessionId, renderTab)}
    </div>
  );
}

// Root node: single pane renders as plain div (no Panel/Group needed).
// Split renders as a Group directly.
function renderRoot(
  node: LayoutNode,
  sessionId: string,
  renderTab: RenderTab,
): React.ReactNode {
  if (node.type === 'pane') {
    return (
      <div className="h-full overflow-hidden">
        <Pane
          paneId={node.id}
          tabs={node.tabs}
          activeTab={node.activeTab}
          sessionId={sessionId}
          renderTab={renderTab}
        />
      </div>
    );
  }

  return (
    <Group
      id={node.id}
      orientation={node.direction}
      className="h-full"
      style={{
        display: 'flex',
        flexDirection: node.direction === 'vertical' ? 'column' : 'row',
        height: '100%',
      }}
    >
      {renderChild(node.children[0], sessionId, renderTab)}
      <ResizeSeparator />
      {renderChild(node.children[1], sessionId, renderTab)}
    </Group>
  );
}

// Child node: always wrapped in Panel (required by react-resizable-panels).
// Nested splits wrap the inner Group in a Panel.
function renderChild(
  node: LayoutNode,
  sessionId: string,
  renderTab: RenderTab,
): React.ReactNode {
  if (node.type === 'pane') {
    return (
      <Panel key={node.id} id={node.id} minSize={10} defaultSize={50}>
        <div className="h-full overflow-hidden">
          <Pane
            paneId={node.id}
            tabs={node.tabs}
            activeTab={node.activeTab}
            sessionId={sessionId}
            renderTab={renderTab}
          />
        </div>
      </Panel>
    );
  }

  // Nested split: wrap the inner Group in a Panel so the parent Group can resize it
  return (
    <Panel key={node.id} id={node.id} minSize={10} defaultSize={50}>
      <Group
        id={`inner-${node.id}`}
        orientation={node.direction}
        style={{
          display: 'flex',
          flexDirection: node.direction === 'vertical' ? 'column' : 'row',
          height: '100%',
          width: '100%',
        }}
      >
        {renderChild(node.children[0], sessionId, renderTab)}
        <ResizeSeparator />
        {renderChild(node.children[1], sessionId, renderTab)}
      </Group>
    </Panel>
  );
}

function ResizeSeparator() {
  return (
    <Separator
      className={cn(
        'relative flex items-center justify-center bg-border flex-shrink-0',
        'data-[orientation=horizontal]:w-1 data-[orientation=horizontal]:cursor-col-resize',
        'data-[orientation=vertical]:h-1 data-[orientation=vertical]:w-full data-[orientation=vertical]:cursor-row-resize',
        'hover:bg-primary/50 transition-colors',
      )}
    >
      <div className="z-10 flex h-4 w-3 items-center justify-center rounded-sm border bg-border opacity-70">
        <GripVertical className="h-2.5 w-2.5" />
      </div>
    </Separator>
  );
}
