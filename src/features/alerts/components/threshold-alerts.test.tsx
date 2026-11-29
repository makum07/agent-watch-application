import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAlert, db } from '@/testing/mocks/db';
import { act, renderApp, screen, waitFor } from '@/testing/test-utils';
import { ThresholdAlerts } from './threshold-alerts';

// A stand-in for the browser WebSocket, so tests can push threshold-monitor events.
class FakeSocket {
  static last: FakeSocket | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() {
    FakeSocket.last = this;
  }
  close() {}
  push(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}

beforeEach(() => vi.stubGlobal('WebSocket', FakeSocket));
afterEach(() => vi.unstubAllGlobals());

describe('threshold alerts', () => {
  it('lists active alerts with a count, and hides resolved ones until asked', async () => {
    db.alerts = [
      buildAlert({ title: 'Release run' }),
      buildAlert({
        title: 'Old run',
        status: 'resolved',
        resolvedAt: Date.now(),
      }),
    ];
    const { user } = renderApp(<ThresholdAlerts />);

    expect(await screen.findByText('Release run')).toBeInTheDocument();
    expect(screen.getByText('1 active')).toBeInTheDocument();
    expect(screen.queryByText('Old run')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show resolved (1)' }));
    expect(screen.getByText('Old run')).toBeInTheDocument();
  });

  it('says so when there are no alerts', async () => {
    renderApp(<ThresholdAlerts />);
    expect(await screen.findByText(/No alerts/)).toBeInTheDocument();
  });

  it('dismisses an alert', async () => {
    db.alerts = [buildAlert({ title: 'Release run' })];
    const { user } = renderApp(<ThresholdAlerts />);

    await user.click(await screen.findByRole('button', { name: /dismiss/i }));

    await waitFor(() =>
      expect(screen.queryByText('1 active')).not.toBeInTheDocument(),
    );
    expect(db.alerts[0].status).toBe('dismissed');
  });

  it('reloads when the threshold monitor pushes a new alert', async () => {
    renderApp(<ThresholdAlerts />);
    await screen.findByText(/No alerts/);

    db.alerts = [buildAlert({ title: 'Runaway session' })];
    act(() =>
      FakeSocket.last?.push({
        type: 'threshold_alert_created',
        alert: db.alerts[0],
      }),
    );

    expect(await screen.findByText('Runaway session')).toBeInTheDocument();
  });

  it('loads and saves threshold settings', async () => {
    const { user } = renderApp(<ThresholdAlerts />);
    await user.click(await screen.findByTitle('Configure thresholds'));

    const cost = await screen.findByLabelText('Cost threshold ($)');
    expect(cost).toHaveValue(5);

    await user.clear(cost);
    await user.type(cost, '12.5');
    await user.type(
      screen.getByLabelText('Teams webhook URL'),
      '  https://example.test/hook  ',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(db.preferences).toMatchObject({
      alertCostThreshold: 12.5,
      alertDurationThresholdHours: 0,
      teamsWebhookUrl: 'https://example.test/hook',
    });
  });
});
