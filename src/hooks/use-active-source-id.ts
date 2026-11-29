'use client';

import { useSyncExternalStore } from 'react';

// The data source picked in the source switcher. It writes the `aw-source` cookie, then
// announces the change with an `aw-source-changed` window event. Undefined means the default.

function subscribe(onChange: () => void) {
  window.addEventListener('aw-source-changed', onChange);
  return () => window.removeEventListener('aw-source-changed', onChange);
}

function readCookie(): string | undefined {
  const match = document.cookie.match(/(?:^|; )aw-source=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

/** The active data source id; re-renders when the user switches source. */
export function useActiveSourceId(): string | undefined {
  return useSyncExternalStore(subscribe, readCookie, () => undefined);
}
