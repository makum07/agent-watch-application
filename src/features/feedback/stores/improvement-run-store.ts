'use client';

import { create } from 'zustand';
import {
  DEFAULT_CLAUDE_CLI_MODEL,
  type ClaudeCliModel,
} from '@/lib/claude-models';
import { translateStreamEvent } from '@/lib/stream-entries';
import type { SessionEvent } from '@/types/events';
import type { StreamEntry } from '@/types/feedback';

// Client state for the improvement run in progress: its live log, the edit
// approvals waiting on the person, the model picked for the next run, and
// whether the review panel is open. Feedback items and cycles are server
// state (see api/).

export type PendingApproval = {
  toolName: string;
  toolInput: Record<string, unknown>;
};

type ImprovementRunStore = {
  streamEntries: StreamEntry[];
  pendingApprovals: Map<string, PendingApproval>;
  model: ClaudeCliModel;
  isStopping: boolean;
  lastError: string | null;
  isPanelOpen: boolean;

  setModel: (model: ClaudeCliModel) => void;
  setStopping: (isStopping: boolean) => void;
  setError: (error: string | null) => void;
  setPanelOpen: (open: boolean) => void;
  clearStream: () => void;
  /** Applies one improvement WebSocket event to the live log and approvals. */
  applyEvent: (event: SessionEvent) => void;
};

let entrySeq = 0;
const stamp = (entry: Omit<StreamEntry, 'id' | 'timestamp'>): StreamEntry => ({
  id: `s-${++entrySeq}`,
  timestamp: Date.now(),
  ...entry,
});

export const useImprovementRunStore = create<ImprovementRunStore>((set) => ({
  streamEntries: [],
  pendingApprovals: new Map(),
  model: DEFAULT_CLAUDE_CLI_MODEL,
  isStopping: false,
  lastError: null,
  isPanelOpen: false,

  setModel: (model) => set({ model }),
  setStopping: (isStopping) => set({ isStopping }),
  setError: (lastError) => set({ lastError }),
  setPanelOpen: (isPanelOpen) => set({ isPanelOpen }),
  clearStream: () => set({ streamEntries: [], pendingApprovals: new Map() }),

  applyEvent: (event) => {
    if (event.type === 'improvement_started') {
      set({ streamEntries: [], pendingApprovals: new Map() });
      return;
    }

    if (event.type === 'improvement_stream_event') {
      const raw = (event as unknown as { event: Record<string, unknown> })
        .event;
      const entries = translateStreamEvent(raw).map(stamp);
      if (entries.length > 0) {
        set((s) => ({ streamEntries: [...s.streamEntries, ...entries] }));
      }
      return;
    }

    if (event.type === 'improvement_permission_request') {
      const { requestId, toolName, toolInput } = event as unknown as {
        requestId: string;
        toolName: string;
        toolInput: Record<string, unknown>;
      };
      set((s) => {
        // Idempotent by requestId — a duplicate delivery of the same request
        // (e.g. a stale WebSocket connection left over from a hot reload)
        // must not render a second approval card for it.
        if (
          s.pendingApprovals.has(requestId) ||
          s.streamEntries.some((e) => e.requestId === requestId)
        ) {
          return s;
        }
        const next = new Map(s.pendingApprovals);
        next.set(requestId, { toolName, toolInput });
        return {
          pendingApprovals: next,
          streamEntries: [
            ...s.streamEntries,
            stamp({
              kind: 'permission_request',
              requestId,
              toolName,
              toolInput,
              approved: null,
            }),
          ],
        };
      });
      return;
    }

    if (event.type === 'improvement_permission_resolved') {
      const { requestId, approved } = event as unknown as {
        requestId: string;
        approved: boolean;
      };
      set((s) => {
        const next = new Map(s.pendingApprovals);
        next.delete(requestId);
        return {
          pendingApprovals: next,
          streamEntries: s.streamEntries.map((e) =>
            e.requestId === requestId ? { ...e, approved } : e,
          ),
        };
      });
    }
  },
}));
