'use client';

import { AlertTriangle, X } from 'lucide-react';

/** A dismissible error line inside a skills panel. */
export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 mb-3 px-2.5 py-2 rounded border border-[var(--aw-red-bright)]/30 bg-[var(--aw-red-bright)]/5 text-[11px] text-[var(--aw-red-bright)]"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
      <span className="flex-1">{message}</span>
      <button
        onClick={onDismiss}
        className="shrink-0 hover:opacity-70"
        aria-label="Dismiss error"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
