'use client';

import { create } from 'zustand';
import {
  DEFAULT_CLAUDE_CLI_MODEL,
  type ClaudeCliModel,
} from '@/lib/claude-models';
import { translateStreamEvent } from '@/lib/stream-entries';
import type { SessionEvent } from '@/types/events';
import type { StreamEntry } from '@/types/feedback';

// Client state for the skill analysis (or fix) run in progress: its live log, the
// model picked for the next run, and the last error. The cycles themselves are
// server state (see api/get-skill-analysis-cycles.ts).

type SkillAnalysisRunStore = {
  /** The skill whose run this is; events for other skills are ignored. */
  skillId: string | null;
  isAnalyzing: boolean;
  isStopping: boolean;
  lastError: string | null;
  streamEntries: StreamEntry[];
  activeCycleId: string | null;
  model: ClaudeCliModel;

  setModel: (model: ClaudeCliModel) => void;
  /** A run was requested for this skill: clear the old log and error. */
  beginRun: (skillId: string) => void;
  /** The server accepted the run for this cycle. */
  runStarted: (cycleId: string) => void;
  /** The run ended, with an error to show if it failed. */
  runEnded: (error?: string) => void;
  setStopping: (isStopping: boolean) => void;
  setError: (error: string | null) => void;
  /** Applies one skill_analysis_* WebSocket event. */
  applyEvent: (event: SessionEvent) => void;
};

let entrySeq = 0;

export const useSkillAnalysisRunStore = create<SkillAnalysisRunStore>(
  (set, get) => ({
    skillId: null,
    isAnalyzing: false,
    isStopping: false,
    lastError: null,
    streamEntries: [],
    activeCycleId: null,
    model: DEFAULT_CLAUDE_CLI_MODEL,

    setModel: (model) => set({ model }),
    beginRun: (skillId) =>
      set({ skillId, isAnalyzing: true, lastError: null, streamEntries: [] }),
    runStarted: (cycleId) => set({ activeCycleId: cycleId }),
    runEnded: (error) =>
      set(
        error === undefined
          ? { isAnalyzing: false, activeCycleId: null }
          : { isAnalyzing: false, activeCycleId: null, lastError: error },
      ),
    setStopping: (isStopping) => set({ isStopping }),
    setError: (lastError) => set({ lastError }),

    applyEvent: (event) => {
      const e = event as unknown as {
        type: string;
        skillId?: string;
        cycleId?: string;
        event?: Record<string, unknown>;
        error?: string;
        cancelled?: boolean;
      };
      if (e.type === 'skill_analysis_started') {
        set({
          skillId: e.skillId ?? get().skillId,
          activeCycleId: e.cycleId ?? get().activeCycleId,
          streamEntries: [],
          isAnalyzing: true,
        });
        return;
      }
      if (e.type === 'skill_analysis_stream_event' && e.event) {
        const entries = translateStreamEvent(e.event).map(
          (entry): StreamEntry => ({
            id: `sk-${++entrySeq}`,
            timestamp: Date.now(),
            ...entry,
          }),
        );
        if (entries.length > 0) {
          set((state) => ({
            streamEntries: [...state.streamEntries, ...entries],
          }));
        }
        return;
      }
      if (e.type === 'skill_analysis_complete') {
        get().runEnded();
        return;
      }
      if (e.type === 'skill_analysis_failed') {
        // A stop the user asked for is not an error to show.
        if (e.cancelled) get().runEnded();
        else get().runEnded(e.error ?? 'Analysis failed');
      }
    },
  }),
);
