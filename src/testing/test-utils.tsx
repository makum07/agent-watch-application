import { render, type RenderOptions } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/app/provider';

/** Renders UI inside the app's providers (a fresh React Query client per call) with a user-event instance. */
export function renderApp(
  ui: React.ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
) {
  return {
    user: userEvent.setup(),
    ...render(ui, { wrapper: AppProvider, ...options }),
  };
}

/** The app's providers, for renderHook's `wrapper`. */
export { AppProvider as TestProviders };

export * from '@testing-library/react';
