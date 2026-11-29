'use client';

import { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  X,
  Trash2,
  Zap,
  Loader2,
  MessageSquare,
  AlertCircle,
  Check,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { ModelSelect } from '@/components/shared/model-select';
import { StopButton } from '@/components/shared/stop-button';
import { cn } from '@/lib/utils';
import type { ImprovementCycle } from '@/types/feedback';
import { useFeedback } from '../api/get-feedback';
import { useImprovementCycles } from '../api/get-improvement-cycles';
import { getImprovementPromptQueryOptions } from '../api/get-improvement-prompt';
import { useApplyImprovements } from '../api/apply-improvements';
import { useStopImprovements } from '../api/stop-improvements';
import { useRewindImprovement } from '../api/rewind-improvement';
import { useDeleteImprovementCycles } from '../api/delete-improvement-cycles';
import { useImprovementEvents } from '../hooks/use-improvement-events';
import { useImprovementRunStore } from '../stores/improvement-run-store';
import { CycleCard } from './cycle-card';
import { FeedbackSummary } from './feedback-summary';

interface FeedbackPanelProps {
  sessionId: string;
  onClose: () => void;
}

export function FeedbackPanel({ sessionId, onClose }: FeedbackPanelProps) {
  const queryClient = useQueryClient();
  const {
    streamEntries,
    pendingApprovals,
    model,
    setModel,
    isStopping,
    setStopping,
    lastError,
    setError,
  } = useImprovementRunStore();

  // WebSocket: receive stream events and send approval responses
  const { send: wsSend } = useImprovementEvents(sessionId);

  const feedbackQuery = useFeedback({ sessionId });
  const items = useMemo(() => feedbackQuery.data ?? [], [feedbackQuery.data]);
  const isLoading = feedbackQuery.isPending;
  // Poll while any cycle is applying, in case the WebSocket misses its end.
  const cyclesQuery = useImprovementCycles({
    sessionId,
    queryConfig: {
      refetchInterval: (query) =>
        query.state.data?.some((c) => c.status === 'applying') ? 3000 : false,
    },
  });
  const cycles = useMemo(() => cyclesQuery.data ?? [], [cyclesQuery.data]);
  const shownError =
    lastError ??
    feedbackQuery.error?.message ??
    cyclesQuery.error?.message ??
    null;

  const showError = { onError: (err: Error) => setError(err.message) };
  const deleteCycles = useDeleteImprovementCycles({
    mutationConfig: showError,
  });
  const applyImprovements = useApplyImprovements();
  const stopImprovements = useStopImprovements();
  const rewindImprovement = useRewindImprovement();
  const isApplying = applyImprovements.isPending;

  const [activeTab, setActiveTab] = useState<'feedback' | 'history'>(
    'feedback',
  );

  // Which cycle is inline-expanded in the history list; until someone picks,
  // the latest non-rewound cycle is.
  const [expandedCycleId, setExpandedCycleId] = useState<
    string | null | undefined
  >(undefined);
  const latestActiveCycleId =
    cycles.find((c) => c.status !== 'rewound')?.id ?? null;
  const shownExpandedCycleId =
    expandedCycleId === undefined ? latestActiveCycleId : expandedCycleId;

  // Apply flow
  const [applyStep, setApplyStep] = useState<
    'idle' | 'loading-preview' | 'editing-prompt' | 'applying'
  >('idle');
  const [promptDraft, setPromptDraft] = useState('');
  const [rewindFromCycle, setRewindFromCycle] = useState<number | null>(null);
  const [promptViewMode, setPromptViewMode] = useState<'preview' | 'edit'>(
    'preview',
  );
  const [skipPermissions, setSkipPermissions] = useState(false);

  // Rewind confirmation
  const [rewindConfirm, setRewindConfirm] = useState<ImprovementCycle | null>(
    null,
  );
  const isRewinding = rewindImprovement.isPending;

  const hasApplying = cycles.some((c) => c.status === 'applying');
  const applyingCycleId =
    cycles.find((c) => c.status === 'applying')?.id ?? null;

  const rewoundCount = cycles.filter((c) => c.status === 'rewound').length;

  async function handlePreview() {
    setApplyStep('loading-preview');
    setRewindFromCycle(null);
    let p: string | null = null;
    try {
      p = await queryClient.fetchQuery(
        getImprovementPromptQueryOptions({ sessionId }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    if (p) {
      setPromptDraft(p);
      setPromptViewMode('preview');
      setApplyStep('editing-prompt');
    } else setApplyStep('idle');
  }

  function handleApply() {
    setApplyStep('applying');
    setError(null);
    applyImprovements.mutate(
      { sessionId, model, customPrompt: promptDraft, skipPermissions },
      {
        // Switch to history and expand the new cycle.
        onSuccess: (cycle) => {
          setActiveTab('history');
          setExpandedCycleId(cycle.id);
        },
        onError: (err) => setError(err.message),
        onSettled: () => {
          setApplyStep('idle');
          setRewindFromCycle(null);
        },
      },
    );
  }

  function handleRewind(cycle: ImprovementCycle) {
    setRewindConfirm(cycle);
  }

  function confirmRewind() {
    const target = rewindConfirm;
    if (!target) return;
    rewindImprovement.mutate(
      { sessionId, cycleId: target.id },
      {
        onSuccess: () => {
          setPromptDraft(target.generatedPrompt);
          setRewindFromCycle(target.cycleNumber);
          setPromptViewMode('preview');
          setApplyStep('editing-prompt');
        },
        onError: (err) => setError(err.message || 'Rewind failed'),
        onSettled: () => setRewindConfirm(null),
      },
    );
  }

  function handleStop() {
    if (!applyingCycleId) return;
    setStopping(true);
    stopImprovements.mutate(
      { sessionId, cycleId: applyingCycleId },
      {
        onError: (err) => setError(err.message),
        onSettled: () => setStopping(false),
      },
    );
  }

  return (
    <div className="flex flex-col h-full bg-[var(--aw-bg-0)] border-l border-[var(--aw-bg-2)] overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex items-center gap-2 px-3 py-2.5 border-b border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)]">
        <MessageSquare className="h-4 w-4 text-[var(--aw-blue)]" />
        <span className="text-sm font-semibold text-[var(--aw-text-0)] flex-1">
          Feedback Review
        </span>
        {items.length > 0 && (
          <span className="text-[10px] bg-[var(--aw-blue)]/15 text-[var(--aw-blue)] border border-[var(--aw-blue)]/30 px-1.5 py-0.5 rounded-full font-medium">
            {items.length}
          </span>
        )}
        <button
          onClick={onClose}
          className="p-1 rounded text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] hover:bg-[var(--aw-bg-2)] transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Apply mode — sticks for whatever "Apply Improvements" runs next */}
      <button
        role="switch"
        aria-checked={skipPermissions}
        onClick={() => setSkipPermissions((v) => !v)}
        title={
          skipPermissions
            ? 'Switch back to reviewing each Edit/Write before it’s applied'
            : 'Switch to --dangerously-skip-permissions — no approval prompts, fully autonomous'
        }
        className={cn(
          'shrink-0 w-full flex items-center justify-between gap-3 px-3 py-2 border-b transition-colors',
          skipPermissions
            ? 'bg-[var(--aw-orange)]/10 border-[var(--aw-orange)]/30 hover:bg-[var(--aw-orange)]/15'
            : 'bg-[var(--aw-bg-1)] border-[var(--aw-bg-2)] hover:bg-[var(--aw-bg-2)]/60',
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {skipPermissions ? (
            <Zap className="h-3.5 w-3.5 text-[var(--aw-orange)] shrink-0" />
          ) : (
            <Check className="h-3.5 w-3.5 text-[var(--aw-text-2)] shrink-0" />
          )}
          <span
            className={cn(
              'text-xs font-semibold truncate',
              skipPermissions
                ? 'text-[var(--aw-orange)]'
                : 'text-[var(--aw-text-1)]',
            )}
          >
            {skipPermissions
              ? 'Skip permissions — fully autonomous'
              : 'Review edits before applying'}
          </span>
        </span>
        <span
          className={cn(
            'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors',
            skipPermissions ? 'bg-[var(--aw-orange)]' : 'bg-[var(--aw-bg-2)]',
          )}
        >
          <span
            className={cn(
              'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
              skipPermissions ? 'translate-x-[18px]' : 'translate-x-0.5',
            )}
          />
        </span>
      </button>

      {/* Model — sticks for whatever "Apply Improvements" runs next */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)]">
        <span className="text-xs font-medium text-[var(--aw-text-2)]">
          Model
        </span>
        <ModelSelect
          value={model}
          onChange={setModel}
          disabled={isApplying || hasApplying}
        />
      </div>

      {/* Tab rail */}
      <div className="shrink-0 flex border-b border-[var(--aw-bg-2)] bg-[var(--aw-bg-0)]">
        {(['feedback', 'history'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'flex-1 py-2 text-xs font-medium transition-colors border-b-2',
              activeTab === tab
                ? 'text-[var(--aw-blue)] border-[var(--aw-blue)]'
                : 'text-[var(--aw-text-2)] border-transparent hover:text-[var(--aw-text-0)]',
            )}
          >
            {tab === 'feedback'
              ? 'Feedback'
              : `History${cycles.length > 0 ? ` (${cycles.length})` : ''}`}
          </button>
        ))}
      </div>

      {/* Error banner */}
      {shownError && (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 bg-[var(--aw-red-bright)]/10 border-b border-[var(--aw-red-bright)]/30">
          <AlertCircle className="h-3.5 w-3.5 text-[var(--aw-red-bright)] shrink-0" />
          <p className="text-[11px] text-[var(--aw-red-bright)] flex-1 truncate">
            {shownError}
          </p>
          <button
            onClick={() => setError(null)}
            className="text-[11px] text-[var(--aw-red-bright)] hover:text-[var(--aw-diff-del-text)] shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {applyStep === 'editing-prompt' ? (
          /* ── Prompt editor — takes over the full content area ── */
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Editor context bar */}
            <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)]">
              {rewindFromCycle !== null ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--aw-orange)] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--aw-text-0)] flex-1">
                    Rewind Cycle #{rewindFromCycle} — Edit &amp; Re-apply
                  </span>
                </>
              ) : (
                <>
                  <FileText className="h-3.5 w-3.5 text-[var(--aw-blue)] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--aw-text-0)] flex-1">
                    Review &amp; Edit Prompt
                  </span>
                </>
              )}
              {/* Preview / Edit toggle */}
              <div className="flex items-center shrink-0 rounded border border-[var(--aw-bg-3)] overflow-hidden text-[10px]">
                <button
                  onClick={() => setPromptViewMode('preview')}
                  className={cn(
                    'px-2 py-0.5 transition-colors',
                    promptViewMode === 'preview'
                      ? 'bg-[var(--aw-blue)] text-white'
                      : 'text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)]',
                  )}
                >
                  Preview
                </button>
                <button
                  onClick={() => setPromptViewMode('edit')}
                  className={cn(
                    'px-2 py-0.5 transition-colors border-l border-[var(--aw-bg-3)]',
                    promptViewMode === 'edit'
                      ? 'bg-[var(--aw-blue)] text-white'
                      : 'text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)]',
                  )}
                >
                  Edit
                </button>
              </div>
              <span className="shrink-0 text-[10px] text-[var(--aw-text-4)] font-mono tabular-nums">
                {promptDraft.length.toLocaleString()} chars
              </span>
            </div>
            {/* Content: rendered preview or raw textarea */}
            {promptViewMode === 'preview' ? (
              <div className="flex-1 overflow-y-auto px-4 py-3">
                <MarkdownRenderer content={promptDraft} size="sm" />
              </div>
            ) : (
              <textarea
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                className="flex-1 w-full px-3 py-2.5 bg-[var(--aw-bg-0)] text-[11px] text-[var(--aw-text-1)] font-mono leading-relaxed focus:outline-none resize-none border-0"
                placeholder="Improvement prompt will appear here…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                    handleApply();
                  if (e.key === 'Escape') {
                    setApplyStep('idle');
                    setRewindFromCycle(null);
                  }
                }}
              />
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {activeTab === 'feedback' ? (
              isLoading ? (
                <div className="flex items-center justify-center h-32 text-[var(--aw-text-2)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-[var(--aw-text-4)] py-16">
                  <MessageSquare className="h-8 w-8 opacity-30" />
                  <div className="text-center px-4">
                    <p className="text-xs font-medium text-[var(--aw-text-2)]">
                      No feedback collected yet
                    </p>
                    <p className="text-[11px] mt-1 leading-relaxed">
                      Open the{' '}
                      <strong className="text-[var(--aw-text-1)]">
                        Feedback
                      </strong>{' '}
                      tab in any agent pane to add notes while reviewing
                    </p>
                  </div>
                </div>
              ) : (
                <FeedbackSummary sessionId={sessionId} items={items} />
              )
            ) : (
              /* ── History tab ── */
              <div className="p-3 space-y-3">
                {/* History header */}
                {cycles.length > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--aw-text-4)]">
                      {cycles.length} cycle{cycles.length !== 1 ? 's' : ''}
                    </span>
                    {rewoundCount > 0 && (
                      <button
                        onClick={() =>
                          deleteCycles.mutate({ sessionId, cycleId: 'rewound' })
                        }
                        className="flex items-center gap-1 text-[10px] text-[var(--aw-text-4)] hover:text-[var(--aw-red-bright)] transition-colors px-1.5 py-0.5 rounded hover:bg-[var(--aw-red-bright)]/10"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                        Clear {rewoundCount} rewound
                      </button>
                    )}
                  </div>
                )}

                {cycles.map((cycle) => (
                  <CycleCard
                    key={cycle.id}
                    cycle={cycle}
                    sessionId={sessionId}
                    isLatest={cycle.id === latestActiveCycleId}
                    isExpanded={shownExpandedCycleId === cycle.id}
                    onToggle={() =>
                      setExpandedCycleId(
                        shownExpandedCycleId === cycle.id ? null : cycle.id,
                      )
                    }
                    onRewind={() => handleRewind(cycle)}
                    onDelete={() =>
                      deleteCycles.mutate({ sessionId, cycleId: cycle.id })
                    }
                    streamEntries={streamEntries}
                    pendingApprovals={pendingApprovals}
                    onApprove={(requestId) =>
                      wsSend({
                        type: 'permission_response',
                        sessionId,
                        cycleId: cycle.id,
                        requestId,
                        approved: true,
                      })
                    }
                    onDeny={(requestId) =>
                      wsSend({
                        type: 'permission_response',
                        sessionId,
                        cycleId: cycle.id,
                        requestId,
                        approved: false,
                      })
                    }
                  />
                ))}

                {cycles.length === 0 && (
                  <div className="text-center py-12 text-[var(--aw-text-4)] text-xs">
                    No improvement cycles yet
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rewind confirmation overlay */}
      {rewindConfirm && (
        <div className="shrink-0 border-t border-[var(--aw-orange)]/40 bg-[var(--aw-orange)]/5 p-3 space-y-2">
          <div className="flex items-start gap-2">
            <RotateCcw className="h-3.5 w-3.5 text-[var(--aw-orange)] shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-[11px] font-medium text-[var(--aw-text-0)]">
                Rewind Cycle #{rewindConfirm.cycleNumber}?
              </p>
              <p className="text-[10px] text-[var(--aw-text-2)] mt-0.5 leading-relaxed">
                The session JSONL will be truncated to the snapshot recorded
                before this cycle ran — removing its messages exactly as Claude
                Code&apos;s{' '}
                <code className="bg-[var(--aw-bg-2)] px-1 rounded font-mono">
                  /rewind
                </code>{' '}
                does. The editor will then open so you can refine the prompt and
                re-apply.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={confirmRewind}
              disabled={isRewinding}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--aw-orange)] hover:bg-[var(--aw-orange)]/80 disabled:opacity-40 text-white text-xs font-medium transition-colors"
            >
              {isRewinding ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RotateCcw className="h-3 w-3" />
              )}
              {isRewinding ? 'Rewinding…' : 'Confirm Rewind'}
            </button>
            <button
              onClick={() => setRewindConfirm(null)}
              disabled={isRewinding}
              className="px-3 py-1.5 rounded border border-[var(--aw-bg-3)] text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] text-xs transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="shrink-0 border-t border-[var(--aw-bg-2)] bg-[var(--aw-bg-0)]">
        {applyStep === 'editing-prompt' ? (
          /* Slim action bar — editor lives in the content area above */
          <div className="px-3 py-2.5 space-y-1.5">
            <p className="text-[10px] text-[var(--aw-text-3)]">
              Applying with{' '}
              <span
                className={
                  skipPermissions
                    ? 'text-[var(--aw-orange)]'
                    : 'text-[var(--aw-blue)]'
                }
              >
                {skipPermissions ? 'permissions skipped' : 'edit review'}
              </span>{' '}
              — change this in &ldquo;Apply mode&rdquo; above.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={handleApply}
                disabled={!promptDraft.trim() || isApplying || hasApplying}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-[var(--aw-blue-action)] hover:bg-[var(--aw-blue-action-hover)] disabled:opacity-40 text-white text-xs font-semibold transition-colors"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" /> Applying…
                  </>
                ) : (
                  <>
                    <Zap className="h-3 w-3" /> Apply Improvements
                  </>
                )}
              </button>
              <button
                onClick={() => {
                  setApplyStep('idle');
                  setRewindFromCycle(null);
                }}
                className="px-3 py-2 rounded border border-[var(--aw-bg-3)] text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] hover:border-[var(--aw-text-4)] text-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="p-3 flex items-center gap-2">
            <button
              onClick={handlePreview}
              disabled={
                items.length === 0 || applyStep !== 'idle' || hasApplying
              }
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded bg-[var(--aw-blue-action)] hover:bg-[var(--aw-blue-action-hover)] disabled:opacity-30 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
            >
              {applyStep === 'loading-preview' ||
              applyStep === 'applying' ||
              hasApplying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              {applyStep === 'loading-preview' ? (
                'Generating prompt…'
              ) : applyStep === 'applying' || hasApplying ? (
                'A cycle is already running…'
              ) : (
                <>
                  Apply Improvements
                  {items.length > 0 && (
                    <span className="text-xs opacity-75 ml-1">
                      ({items.length})
                    </span>
                  )}
                </>
              )}
            </button>
            {hasApplying && applyingCycleId && (
              <StopButton onClick={handleStop} stopping={isStopping} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
