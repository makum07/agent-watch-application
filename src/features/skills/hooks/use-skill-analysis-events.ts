'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket } from '@/hooks/use-websocket';
import {
  extractCliSessionId,
  extractResolvedModel,
} from '@/lib/stream-entries';
import type { SessionEvent } from '@/types/events';
import type { SkillAnalysisCycle } from '@/types/skills';
import { getSkillQueryOptions } from '../api/get-skill';
import { getSkillAnalysisCyclesQueryOptions } from '../api/get-skill-analysis-cycles';
import { useSkillAnalysisRunStore } from '../stores/skill-analysis-run-store';

const SKILL_ANALYSIS_EVENTS = new Set([
  'skill_analysis_started',
  'skill_analysis_stream_event',
  'skill_analysis_complete',
  'skill_analysis_failed',
]);

/** Feeds this skill's analysis WebSocket events into the run store and the cached queries. */
export function useSkillAnalysisEvents(skillId: string, sourceId?: string) {
  const queryClient = useQueryClient();
  const applyEvent = useSkillAnalysisRunStore((s) => s.applyEvent);

  const onEvent = useCallback(
    (event: SessionEvent) => {
      if (!SKILL_ANALYSIS_EVENTS.has(event.type)) return;
      const { skillId: eventSkillId, cycleId } = event as unknown as {
        skillId?: string;
        cycleId?: string;
      };
      if (eventSkillId !== skillId) return;
      applyEvent(event);

      const cyclesKey = getSkillAnalysisCyclesQueryOptions({
        skillId,
        sourceId,
      }).queryKey;

      if (event.type === 'skill_analysis_stream_event') {
        // Confirms the model picker's choice took effect and records the CLI session id.
        const raw = (event as unknown as { event: Record<string, unknown> })
          .event;
        const model = extractResolvedModel(raw);
        const cliSessionId = extractCliSessionId(raw);
        if (model || cliSessionId) {
          queryClient.setQueryData<SkillAnalysisCycle[]>(cyclesKey, (cycles) =>
            cycles?.map((c) =>
              c.id === cycleId
                ? {
                    ...c,
                    model: model ?? c.model,
                    cliSessionId: cliSessionId ?? c.cliSessionId,
                  }
                : c,
            ),
          );
        }
      }

      if (event.type === 'skill_analysis_complete') {
        queryClient.invalidateQueries({ queryKey: cyclesKey });
        queryClient.invalidateQueries({
          queryKey: getSkillQueryOptions({ skillId, sourceId }).queryKey,
        });
      }
      if (event.type === 'skill_analysis_failed') {
        queryClient.invalidateQueries({ queryKey: cyclesKey });
      }
    },
    [applyEvent, queryClient, skillId, sourceId],
  );

  useWebSocket(onEvent);
}
