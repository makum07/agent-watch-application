import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionStore } from '@/store/session-store';
import { FakeSocket } from '@/testing/fake-socket';
import { db } from '@/testing/mocks/db';
import { act, renderApp, screen, waitFor, within } from '@/testing/test-utils';
import type { FeedbackItem } from '@/types/feedback';
import type { Agent, Session } from '@/types/session';
import { useImprovementRunStore } from '../stores/improvement-run-store';
import { FeedbackPanel } from './feedback-panel';
import { FeedbackTab } from './feedback-tab';

const initialRunState = useImprovementRunStore.getState();
const agent = {
  id: 'a1',
  type: 'subagent',
  subagentType: 'test-runner',
  description: 'Test runner',
  depth: 1,
} as unknown as Agent;

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket);
  FakeSocket.reset();
  useImprovementRunStore.setState(initialRunState, true);
  useSessionStore.setState({
    session: { id: 's1', agents: [agent] } as unknown as Session,
    agentMap: new Map([['a1', agent]]),
  });
});
afterEach(() => vi.unstubAllGlobals());

function item(overrides: Partial<FeedbackItem>): FeedbackItem {
  return {
    id: 'fb-1',
    sessionId: 's1',
    agentId: 'a1',
    agentName: 'Test runner',
    category: 'missing_context',
    text: 'Read the spec first',
    messageId: null,
    artifactId: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('agent feedback tab', () => {
  it('adds feedback for the agent and clears the box', async () => {
    const { user } = renderApp(<FeedbackTab sessionId="s1" agentId="a1" />);

    const box = await screen.findByRole('textbox');
    await user.type(box, 'Check the flaky test before retrying');
    await user.click(screen.getByRole('button', { name: /Add Feedback/ }));

    expect(
      await screen.findByText('Check the flaky test before retrying'),
    ).toBeInTheDocument();
    expect(box).toHaveValue('');
    expect(db.feedbackItems[0]).toMatchObject({
      agentId: 'a1',
      category: 'missing_context',
    });
  });

  it("deletes an item and only shows this agent's feedback", async () => {
    db.feedbackItems = [
      item({ id: 'fb-1' }),
      item({ id: 'fb-2', agentId: 'a2', text: 'Someone else' }),
    ];
    const { user } = renderApp(<FeedbackTab sessionId="s1" agentId="a1" />);

    expect(await screen.findByText('Read the spec first')).toBeInTheDocument();
    expect(screen.queryByText('Someone else')).not.toBeInTheDocument();

    await user.click(screen.getByTitle(/delete/i));
    await waitFor(() =>
      expect(screen.queryByText('Read the spec first')).not.toBeInTheDocument(),
    );
    expect(db.feedbackItems.map((i) => i.id)).toEqual(['fb-2']);
  });
});

describe('feedback review panel', () => {
  it('previews the prompt, applies it, and relays an edit approval over the WebSocket', async () => {
    db.feedbackItems = [item({})];
    const { user } = renderApp(
      <FeedbackPanel sessionId="s1" onClose={() => {}} />,
    );

    await user.click(
      await screen.findByRole('button', { name: /Apply Improvements\s*\(1\)/ }),
    );
    expect(
      await screen.findByText('Improve the agents from this feedback'),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /^Apply Improvements$/ }),
    );
    await waitFor(() => expect(db.improvementRequests).toHaveLength(1));
    expect(db.improvementRequests[0]).toMatchObject({
      customPrompt: '# Improve the agents from this feedback',
    });

    // The run asks to edit a file; the person approves it in the panel.
    act(() =>
      FakeSocket.broadcast({
        type: 'improvement_permission_request',
        sessionId: 's1',
        cycleId: 'imp-1',
        requestId: 'req-1',
        toolName: 'Edit',
        toolInput: {
          file_path: '/repo/.claude/agents/test-runner.md',
          old_string: 'a',
          new_string: 'b',
        },
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(FakeSocket.sent).toContainEqual(
      expect.objectContaining({
        type: 'permission_response',
        requestId: 'req-1',
        approved: true,
      }),
    );

    // The run finishes; the cycle list reloads with its final status.
    db.improvementCycles[0] = {
      ...db.improvementCycles[0],
      status: 'completed',
    };
    act(() =>
      FakeSocket.broadcast({
        type: 'improvement_complete',
        sessionId: 's1',
        cycleId: 'imp-1',
      }),
    );
    const history = await screen.findByRole('button', {
      name: /History \(1\)/,
    });
    expect(
      within(history.parentElement as HTMLElement).getByText(/History/),
    ).toBeInTheDocument();
  });
});
