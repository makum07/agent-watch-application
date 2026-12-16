import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/testing/mocks/db';
import {
  fireEvent,
  renderApp,
  screen,
  waitFor,
  within,
} from '@/testing/test-utils';
import { useWorkspaceStore } from '@/store/workspace-store';
import type { Session } from '@/types/session';
import type { WorkspaceSnapshot } from '@/types/workspace';
import type { RenderTab } from '../types/render-tab';
import { WorkspaceView } from './workspace-view';

const initialLayoutState = useWorkspaceStore.getState();

const session = {
  id: 's1',
  project: '/home/dev/demo-app',
  totalAgents: 2,
  agents: [
    {
      id: 'root',
      parentId: null,
      depth: 0,
      subagentType: null,
      description: 'Build the API',
    },
    {
      id: 'child',
      parentId: 'root',
      depth: 1,
      subagentType: 'tester',
      description: 'Write tests',
    },
  ],
} as unknown as Session;

// Stands in for the route's mapping from tab types to feature views.
const renderTab: RenderTab = (tab, { paneId }) => (
  <p>
    {tab.type === 'agent' ? `agent ${tab.agentId}` : tab.type} in {paneId}
  </p>
);

function renderView(
  overrides: Partial<React.ComponentProps<typeof WorkspaceView>> = {},
) {
  return renderApp(
    <WorkspaceView
      sessionId="s1"
      renderTab={renderTab}
      renderSidebar={() => <aside>Agents</aside>}
      review={{
        isOpen: false,
        count: 0,
        onToggle: () => {},
        panel: <p>Review panel</p>,
      }}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  useWorkspaceStore.setState(initialLayoutState, true);
  db.sessions = { s1: session };
});

describe('workspace view', () => {
  it("opens the orchestrator in a pane when there's no saved layout", async () => {
    const onSessionChange = vi.fn();
    renderView({ onSessionChange });

    expect(await screen.findByText('agent root in main')).toBeInTheDocument();
    expect(screen.getByText('Agents')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'demo-app' })).toBeInTheDocument();
    expect(onSessionChange).toHaveBeenCalled();
  });

  it('offers to resume a saved layout, or to start fresh', async () => {
    const saved: WorkspaceSnapshot = {
      id: 'auto_s1',
      sessionId: 's1',
      savedAt: '2026-01-01T00:00:00.000Z',
      isAutoSave: true,
      name: null,
      layout: {
        type: 'pane',
        id: 'saved-pane',
        tabs: [{ type: 'analytics', label: 'Analytics' }],
        activeTab: 0,
      },
      paneStates: {},
      sidebarCollapsed: false,
      sidebarWidth: 256,
      globalSearchQuery: null,
      activeFilters: {} as WorkspaceSnapshot['activeFilters'],
    };
    db.workspaceSnapshots = [saved];
    const { user } = renderView();

    expect(
      await screen.findByRole('heading', { name: 'Resume Session' }),
    ).toBeInTheDocument();
    expect(screen.getByText('analytics in saved-pane')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Start fresh' }));
    expect(
      screen.queryByRole('heading', { name: 'Resume Session' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('agent root in main-fresh')).toBeInTheDocument();
  });

  it('saves the layout under a name and deletes it again', async () => {
    const { user } = renderView();
    await screen.findByText('agent root in main');

    await user.click(screen.getByRole('button', { name: /Layout/ }));
    // In jsdom the resizable panels keep focus on their separator, so keystrokes never reach
    // the box; set its value directly.
    fireEvent.change(screen.getByPlaceholderText('Save current layout…'), {
      target: { value: 'Two up' },
    });
    await user.click(screen.getByRole('button', { name: 'Save layout' }));

    await waitFor(() =>
      expect(db.workspaceSnapshots.map((s) => s.name)).toContain('Two up'),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Delete layout Two up' }),
    );
    await waitFor(() =>
      expect(db.workspaceSnapshots.filter((s) => !s.isAutoSave)).toEqual([]),
    );
    expect(screen.queryByText('Two up')).not.toBeInTheDocument();
  });

  it('shows the review count and panel it is given', async () => {
    const onToggle = vi.fn();
    const { user } = renderView({
      review: { isOpen: true, count: 3, onToggle, panel: <p>Review panel</p> },
    });

    const button = await screen.findByRole('button', { name: /Review/ });
    expect(within(button).getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Review panel')).toBeInTheDocument();
    await user.click(button);
    expect(onToggle).toHaveBeenCalled();
  });

  it("says when the session can't be loaded", async () => {
    db.sessions = {};
    renderView();
    expect(await screen.findByText('Session not found')).toBeInTheDocument();
  });
});
