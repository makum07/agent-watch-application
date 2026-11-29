import { describe, expect, it, vi } from 'vitest';
import { db } from '@/testing/mocks/db';
import { router } from '@/testing/setup-tests';
import { renderApp, screen, waitFor, within } from '@/testing/test-utils';
import { SourcePathsSettings } from './source-paths-settings';
import { SourceSwitcher } from './source-switcher';

function renderSources() {
  return renderApp(
    <>
      <SourceSwitcher initialSourceId="default" />
      <SourcePathsSettings />
    </>,
  );
}

const wsl = {
  id: 'wsl',
  label: 'WSL',
  path: '//wsl.localhost/Ubuntu/home/dev/.claude',
  available: true,
  removable: true,
};

describe('data sources', () => {
  it('prefills the path from the first source and enables Add once a label is typed', async () => {
    const { user } = renderSources();

    const path = await screen.findByLabelText(/path to/i);
    await waitFor(() => expect(path).toHaveValue('/home/dev/.claude'));
    const add = screen.getByRole('button', { name: /add/i });
    expect(add).toBeDisabled();

    await user.type(screen.getByLabelText('Label'), 'WSL');
    expect(add).toBeEnabled();
  });

  it('adds a source, shows it in the switcher too, and resets the form', async () => {
    const { user } = renderSources();
    const path = await screen.findByLabelText(/path to/i);
    // The switcher stays hidden while there is only one source.
    expect(
      screen.queryByRole('button', { name: 'Default' }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Label'), 'WSL');
    await user.clear(path);
    await user.type(path, '//wsl.localhost/Ubuntu/home/dev/.claude');
    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(
      await screen.findByText('//wsl.localhost/Ubuntu/home/dev/.claude'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /^WSL/ }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Label')).toHaveValue('');
    expect(path).toHaveValue('/home/dev/.claude');
  });

  it("shows the server's error when a source can't be added", async () => {
    db.sources.push(wsl);
    const { user } = renderSources();

    await user.type(await screen.findByLabelText('Label'), 'WSL');
    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(
      await screen.findByText('A source named "WSL" already exists'),
    ).toBeInTheDocument();
  });

  it('removes a source; removing the active one switches to the first remaining source', async () => {
    db.sources.push(wsl);
    document.cookie = 'aw-source=wsl; path=/';
    const changed = vi.fn();
    window.addEventListener('aw-source-changed', changed);
    const { user } = renderSources();

    const row = (await screen.findByText(wsl.path)).closest(
      'div.flex',
    ) as HTMLElement;
    await user.click(
      within(row.parentElement as HTMLElement).getByTitle('Remove source'),
    );

    await waitFor(() =>
      expect(screen.queryByText(wsl.path)).not.toBeInTheDocument(),
    );
    expect(document.cookie).toContain('aw-source=default');
    expect(changed).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'default' }),
    );
    expect(router.refresh).toHaveBeenCalled();
    window.removeEventListener('aw-source-changed', changed);
  });

  it('switches the active source from the switcher', async () => {
    db.sources.push(wsl);
    const { user } = renderSources();

    await user.click(await screen.findByRole('button', { name: /^WSL/ }));

    expect(document.cookie).toContain('aw-source=wsl');
    expect(router.refresh).toHaveBeenCalled();
  });
});
