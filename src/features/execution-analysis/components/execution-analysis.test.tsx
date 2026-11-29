import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionStore } from '@/store/session-store';
import { FakeSocket } from '@/testing/fake-socket';
import { db } from '@/testing/mocks/db';
import { act, renderApp, screen, waitFor } from '@/testing/test-utils';
import type { Session } from '@/types/session';
import { useAnalysisRunStore } from '../stores/analysis-run-store';
import { ExecutionAnalysis } from './execution-analysis';

const initialRunState = useAnalysisRunStore.getState();
const addFeedback = vi.fn(async () => true);

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket);
  FakeSocket.reset();
  useAnalysisRunStore.setState(initialRunState, true);
  useSessionStore.setState({
    session: { id: 's1', agents: [] } as unknown as Session,
    agentMap: new Map(),
  });
});
afterEach(() => vi.unstubAllGlobals());

function pushEvent(event: Record<string, unknown>) {
  act(() => FakeSocket.broadcast({ sessionId: 's1', ...event }));
}

describe('execution analysis panel', () => {
  it('runs an analysis, streams its progress, and reloads the cycle when it completes', async () => {
    const { user } = renderApp(
      <ExecutionAnalysis sessionId="s1" onAddFeedback={addFeedback} />,
    );

    await user.click(
      await screen.findByRole('button', { name: /Run AI Analysis/ }),
    );

    expect(await screen.findByText('#1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyzing/ })).toBeDisabled();
    expect(db.analysisRequests[0]).toMatchObject({ model: expect.any(String) });

    pushEvent({
      type: 'execution_analysis_stream_event',
      cycleId: 'cycle-1',
      event: {
        type: 'system',
        subtype: 'init',
        model: 'claude-sonnet-5',
        session_id: 'cli-1',
      },
    });
    pushEvent({
      type: 'execution_analysis_stream_event',
      cycleId: 'cycle-1',
      event: {
        type: 'assistant',
        message: {
          content: [{ type: 'text', text: 'Reviewing the orchestrator' }],
        },
      },
    });
    expect(
      await screen.findByText(/Reviewing the orchestrator/),
    ).toBeInTheDocument();
    // The init event's model is shown on the running cycle.
    expect(
      screen.getByTitle('Model the CLI actually ran with'),
    ).toHaveTextContent('claude-sonnet-5');

    db.analysisCycles[0] = {
      ...db.analysisCycles[0],
      status: 'completed',
      analysisResponse: 'All agents followed their instructions.',
    };
    pushEvent({ type: 'execution_analysis_complete', cycleId: 'cycle-1' });

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Run AI Analysis/ }),
      ).toBeEnabled(),
    );
    expect(await screen.findByText('Completed')).toBeInTheDocument();
  });

  it('shows the failure message when a run fails', async () => {
    const { user } = renderApp(
      <ExecutionAnalysis sessionId="s1" onAddFeedback={addFeedback} />,
    );
    await user.click(
      await screen.findByRole('button', { name: /Run AI Analysis/ }),
    );
    await screen.findByText('#1');

    db.analysisCycles[0] = { ...db.analysisCycles[0], status: 'failed' };
    pushEvent({
      type: 'execution_analysis_failed',
      cycleId: 'cycle-1',
      error: 'claude exited with code 1',
    });

    expect(
      await screen.findByText(/claude exited with code 1/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Run AI Analysis/ }),
    ).toBeEnabled();
  });

  it('previews the prompt and runs an edited version of it', async () => {
    const { user } = renderApp(
      <ExecutionAnalysis sessionId="s1" onAddFeedback={addFeedback} />,
    );

    await user.click(
      await screen.findByRole('button', { name: /Preview Prompt/ }),
    );
    expect(await screen.findByText('Analyse session s1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole('textbox');
    // Appending: emptying the editor hides the whole prompt panel (existing behaviour).
    await user.type(editor, ' Focus on the test agent');
    await user.click(screen.getByRole('button', { name: 'Run' }));

    await waitFor(() =>
      expect(db.analysisRequests[0]).toMatchObject({
        customPrompt: '# Analyse session s1 Focus on the test agent',
      }),
    );
  });

  it('stops a running analysis and deletes a finished cycle', async () => {
    const { user } = renderApp(
      <ExecutionAnalysis sessionId="s1" onAddFeedback={addFeedback} />,
    );
    await user.click(
      await screen.findByRole('button', { name: /Run AI Analysis/ }),
    );
    await screen.findByText('#1');

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled(),
    );

    db.analysisCycles[0] = { ...db.analysisCycles[0], status: 'cancelled' };
    pushEvent({
      type: 'execution_analysis_failed',
      cycleId: 'cycle-1',
      error: 'Cancelled',
    });
    await screen.findByText('Cancelled', { selector: 'span' });

    await user.click(screen.getByTitle('Delete this cycle'));
    await waitFor(() =>
      expect(screen.queryByText('#1')).not.toBeInTheDocument(),
    );
    expect(db.analysisCycles).toEqual([]);
  });
});
