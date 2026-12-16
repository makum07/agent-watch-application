'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket } from '@/hooks/use-websocket';
import type { ExecutionAnalysisCycle } from '@/types/analytics';
import type { SessionEvent } from '@/types/events';
import { getAnalysisCyclesQueryOptions } from '../api/get-analysis-cycles';
import { useAnalysisRunStore } from '../stores/analysis-run-store';

const ANALYSIS_EVENTS = new Set([
  'execution_analysis_started',
  'execution_analysis_stream_event',
  'execution_analysis_complete',
  'execution_analysis_failed',
]);

/** Feeds a session's analysis WebSocket events into the run store and the cycles query. */
export function useAnalysisEvents(sessionId: string) {
  const queryClient = useQueryClient();
  const applyEvent = useAnalysisRunStore((s) => s.applyEvent);

  const onEvent = useCallback(
    (event: SessionEvent) => {
      if (!ANALYSIS_EVENTS.has(event.type)) return;
      const cyclesKey = getAnalysisCyclesQueryOptions({ sessionId }).queryKey;

      const init = applyEvent(event);
      if (init) {
        // Confirms the model picker's choice took effect and records the CLI session id.
        const activeId = useAnalysisRunStore.getState().activeCycleId;
        queryClient.setQueryData<ExecutionAnalysisCycle[]>(
          cyclesKey,
          (cycles) =>
            cycles?.map((c) =>
              c.id === activeId
                ? {
                    ...c,
                    model: init.model ?? c.model,
                    cliSessionId: init.cliSessionId ?? c.cliSessionId,
                  }
                : c,
            ),
        );
      }

      if (
        event.type === 'execution_analysis_complete' ||
        event.type === 'execution_analysis_failed'
      ) {
        queryClient.invalidateQueries({ queryKey: cyclesKey });
      }
    },
    [applyEvent, queryClient, sessionId],
  );

  useWebSocket(onEvent);
}
