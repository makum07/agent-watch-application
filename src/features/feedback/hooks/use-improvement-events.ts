'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket } from '@/hooks/use-websocket';
import type { SessionEvent } from '@/types/events';
import { getImprovementCyclesQueryOptions } from '../api/get-improvement-cycles';
import { useImprovementRunStore } from '../stores/improvement-run-store';

const IMPROVEMENT_EVENTS = new Set([
  'improvement_started',
  'improvement_stream_event',
  'improvement_permission_request',
  'improvement_permission_resolved',
  'improvement_complete',
  'improvement_failed',
]);

/**
 * Feeds a session's improvement WebSocket events into the run store and the
 * cycles query. Returns the socket's `send`, which answers edit approvals.
 */
export function useImprovementEvents(sessionId: string) {
  const queryClient = useQueryClient();
  const applyEvent = useImprovementRunStore((s) => s.applyEvent);

  const onEvent = useCallback(
    (event: SessionEvent) => {
      if (!IMPROVEMENT_EVENTS.has(event.type)) return;
      applyEvent(event);
      if (
        event.type === 'improvement_complete' ||
        event.type === 'improvement_failed'
      ) {
        queryClient.invalidateQueries({
          queryKey: getImprovementCyclesQueryOptions({ sessionId }).queryKey,
        });
      }
    },
    [applyEvent, queryClient, sessionId],
  );

  return useWebSocket(onEvent);
}
