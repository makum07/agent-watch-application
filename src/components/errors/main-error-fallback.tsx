'use client';

import type { FallbackProps } from 'react-error-boundary';

/** Shown when a render error escapes every closer error boundary. */
export function MainErrorFallback({
  error,
  resetErrorBoundary,
}: FallbackProps) {
  return (
    <div
      role="alert"
      className="flex h-screen w-screen flex-col items-center justify-center gap-3 text-center"
    >
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <button
        type="button"
        className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent"
        onClick={() => {
          resetErrorBoundary();
          window.location.assign(window.location.origin);
        }}
      >
        Back to home
      </button>
    </div>
  );
}
