'use client';

import { useEffect } from 'react';
import { useSessionStore } from '@/store/session-store';
import { useSessionQuery } from '../api/get-session';

/**
 * Loads the session and publishes it to the shared session store, which the
 * agents and analytics views read. The session counts as loaded once the store
 * holds it, so nothing renders against the previous session's agents.
 */
export function useSession(sessionId: string) {
  const query = useSessionQuery({ sessionId });
  const setSession = useSessionStore((s) => s.setSession);
  const stored = useSessionStore((s) => s.session);

  useEffect(() => {
    if (query.data) setSession(query.data);
  }, [query.data, setSession]);

  const session = stored?.id === sessionId ? stored : null;
  return {
    session,
    isLoading: query.isPending || (!!query.data && !session),
    error: query.error ? query.error.message : null,
    reload: () => query.refetch(),
  };
}
