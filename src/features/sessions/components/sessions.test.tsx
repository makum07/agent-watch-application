import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { buildHistory, db } from '@/testing/mocks/db';
import { server } from '@/testing/mocks/server';
import { router } from '@/testing/setup-tests';
import { renderApp, screen, waitFor } from '@/testing/test-utils';
import { SessionCard } from './session-card';
import { SessionPinToggle } from './session-pin-toggle';
import { SessionSearch } from './session-search';

const sessionId = '0f3c2a10-5b7e-4c1d-9a2e-3d4f5a6b7c8d';

describe('session search', () => {
  it('shows matching sessions after typing and opens the first on Enter', async () => {
    db.history = [
      buildHistory({ title: 'Add a health check endpoint' }),
      buildHistory({ sessionId: 'other', title: 'Write release notes' }),
    ];
    const { user } = renderApp(<SessionSearch />);

    const box = screen.getByPlaceholderText(/search sessions/i);
    await user.type(box, 'health');

    expect(
      await screen.findByText('Add a health check endpoint'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Write release notes')).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(router.push).toHaveBeenCalledWith(`/session/${sessionId}`);
  });

  it('goes straight to a pasted session ID without searching', async () => {
    const { user } = renderApp(<SessionSearch />);

    await user.type(
      screen.getByPlaceholderText(/search sessions/i),
      `/projects/demo/${sessionId}.jsonl{Enter}`,
    );

    expect(router.push).toHaveBeenCalledWith(`/session/${sessionId}`);
  });
});

describe('session pin toggle', () => {
  it('reflects and toggles the stored pin', async () => {
    db.history = [buildHistory({ isPinned: true })];
    const { user } = renderApp(<SessionPinToggle sessionId={sessionId} />);

    await user.click(await screen.findByTitle('Unpin'));

    expect(await screen.findByTitle('Pin')).toBeInTheDocument();
    expect(db.history[0].isPinned).toBe(false);
  });

  it('rolls the star back when the server rejects the change', async () => {
    db.history = [buildHistory()];
    server.use(
      http.put('*/api/v2/history/:sessionId', () =>
        HttpResponse.json({ error: 'boom' }, { status: 500 }),
      ),
    );
    const { user } = renderApp(<SessionPinToggle sessionId={sessionId} />);

    await user.click(await screen.findByTitle('Favorite'));

    await waitFor(() =>
      expect(screen.getByTitle('Favorite')).toBeInTheDocument(),
    );
    expect(db.history[0].isFavorite).toBe(false);
  });
});

describe('session card', () => {
  it('pins a session and refreshes the home page lists', async () => {
    db.history = [buildHistory()];
    const { user } = renderApp(<SessionCard session={db.history[0]} />);

    await user.click(screen.getByTitle('Pin'));

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(db.history[0].isPinned).toBe(true);
  });
});
