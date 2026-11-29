import { describe, expect, it } from 'vitest';
import { db } from '@/testing/mocks/db';
import { renderApp, screen } from '@/testing/test-utils';
import { ArtifactsTab } from './artifacts-tab';

const written = {
  id: 'w1',
  file_path: '/repo/docs/notes.md',
  tool_name: 'Write',
  type: 'create' as const,
  timestamp: 1,
  content_size: 20,
};
const edited = {
  id: 'e1',
  file_path: '/repo/src/app.ts',
  tool_name: 'Edit',
  type: 'modify' as const,
  timestamp: 2,
  content_size: 40,
};

describe('agent artifacts tab', () => {
  it('lists the files an agent wrote and edited, and filters them', async () => {
    db.agentArtifacts.a1 = [written, edited];
    const { user } = renderApp(
      <ArtifactsTab sessionId="s1" agentId="a1" paneId="p1" />,
    );

    expect(await screen.findByText('notes.md')).toBeInTheDocument();
    expect(screen.getByText('app.ts')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Modified (1)' }));
    expect(screen.queryByText('notes.md')).not.toBeInTheDocument();
    expect(screen.getByText('app.ts')).toBeInTheDocument();
  });

  it('opens a file inline, or shows why it cannot be read', async () => {
    db.agentArtifacts.a1 = [written, edited];
    db.files['/repo/src/app.ts'] = 'export const answer = 42;';
    const { user } = renderApp(
      <ArtifactsTab sessionId="s1" agentId="a1" paneId="p1" />,
    );

    await user.click(await screen.findByText('app.ts'));
    expect(
      await screen.findByText(/export const answer = 42;/),
    ).toBeInTheDocument();

    await user.click(screen.getByText('notes.md'));
    expect(
      await screen.findByText(/File not found|no longer exists/i),
    ).toBeInTheDocument();
  });

  it('says so when the agent changed no files', async () => {
    renderApp(<ArtifactsTab sessionId="s1" agentId="a1" paneId="p1" />);
    expect(await screen.findByText('No files produced')).toBeInTheDocument();
  });
});
