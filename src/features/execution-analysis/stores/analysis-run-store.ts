'use client';

import { create } from 'zustand';
import {
  DEFAULT_CLAUDE_CLI_MODEL,
  type ClaudeCliModel,
} from '@/lib/claude-models';
import {
  extractCliSessionId,
  extractResolvedModel,
  translateStreamEvent,
} from '@/lib/stream-entries';
import type { SessionEvent } from '@/types/events';
import type { StreamEntry } from '@/types/feedback';

// Client state for the analysis run in progress: its live log, the model picked
// for the next run, and the last error. The cycles themselves are server state
// (see api/get-analysis-cycles.ts).

/** What the CLI's init event reported about the run, for patching the cached cycle. */
export type RunInitInfo = { model: string | null; cliSessionId: string | null };

type AnalysisRunStore = {
  isAnalyzing: boolean;
  isStopping: boolean;
  lastError: string | null;
  streamEntries: StreamEntry[];
  activeCycleId: string | null;
  model: ClaudeCliModel;

  setModel: (model: ClaudeCliModel) => void;
  /** A run was requested: clear the old log and error. */
  beginRun: () => void;
  /** The server accepted the run and created this cycle. */
  runStarted: (cycleId: string) => void;
  /** The run ended, with an error to show if it failed. */
  runEnded: (error?: string) => void;
  setStopping: (isStopping: boolean) => void;
  setError: (error: string | null) => void;
  /** Applies one execution-analysis WebSocket event; returns init info when the event carries it. */
  applyEvent: (event: SessionEvent) => RunInitInfo | null;
};

let entrySeq = 0;

export const useAnalysisRunStore = create<AnalysisRunStore>((set) => ({
  isAnalyzing: false,
  isStopping: false,
  lastError: null,
  streamEntries: [],
  activeCycleId: null,
  model: DEFAULT_CLAUDE_CLI_MODEL,

  setModel: (model) => set({ model }),
  beginRun: () =>
    set({ isAnalyzing: true, lastError: null, streamEntries: [] }),
  runStarted: (cycleId) => set({ activeCycleId: cycleId }),
  runEnded: (error) =>
    set(
      error === undefined
        ? { isAnalyzing: false }
        : { isAnalyzing: false, lastError: error },
    ),
  setStopping: (isStopping) => set({ isStopping }),
  setError: (lastError) => set({ lastError }),

  applyEvent: (event) => {
    if (event.type === 'execution_analysis_started') {
      set({ streamEntries: [], isAnalyzing: true });
      return null;
    }
    if (event.type === 'execution_analysis_stream_event') {
      const raw = (event as unknown as { event: Record<string, unknown> })
        .event;
      const entries = translateStreamEvent(raw).map((entry): StreamEntry => ({
        id: `ea-${++entrySeq}`,
        timestamp: Date.now(),
        ...entry,
      }));
      if (entries.length > 0) {
        set((state) => ({
          streamEntries: [...state.streamEntries, ...entries],
        }));
      }
      const model = extractResolvedModel(raw);
      const cliSessionId = extractCliSessionId(raw);
      return model || cliSessionId ? { model, cliSessionId } : null;
    }
    if (event.type === 'execution_analysis_complete') {
      set({ isAnalyzing: false });
      return null;
    }
    if (event.type === 'execution_analysis_failed') {
      set({
        isAnalyzing: false,
        lastError: (event as unknown as { error: string }).error,
      });
      return null;
    }
    return null;
  },
}));
