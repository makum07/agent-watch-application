'use client';

import type { AddFeedback } from '../types/add-feedback';
import { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Sparkles, Play, Loader2, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { ModelSelect } from '@/components/shared/model-select';
import { StopButton } from '@/components/shared/stop-button';
import { useAnalysisCycles } from '../api/get-analysis-cycles';
import { getAnalysisPromptQueryOptions } from '../api/get-analysis-prompt';
import { useStartAnalysis } from '../api/start-analysis';
import { useStopAnalysis } from '../api/stop-analysis';
import { useDeleteAnalysisCycle } from '../api/delete-analysis-cycle';
import { useAnalysisEvents } from '../hooks/use-analysis-events';
import { useAnalysisRunStore } from '../stores/analysis-run-store';
import { CycleCard } from './cycle-card';

interface ExecutionAnalysisProps {
  sessionId: string;
  /** Records a finding as feedback; supplied by the workspace from the feedback feature. */
  onAddFeedback: AddFeedback;
}

export function ExecutionAnalysis({
  sessionId,
  onAddFeedback,
}: ExecutionAnalysisProps) {
  const queryClient = useQueryClient();
  const {
    isAnalyzing,
    isStopping,
    lastError,
    streamEntries,
    activeCycleId,
    model,
    setModel,
    beginRun,
    runStarted,
    runEnded,
    setStopping,
    setError,
  } = useAnalysisRunStore();
  useAnalysisEvents(sessionId);

  // Poll while analyzing — catches completion if the WebSocket drops its end event.
  const cyclesQuery = useAnalysisCycles({
    sessionId,
    queryConfig: { refetchInterval: isAnalyzing ? 10_000 : false },
  });
  const cycles = useMemo(() => cyclesQuery.data ?? [], [cyclesQuery.data]);
  const shownError =
    lastError ?? (cyclesQuery.error ? cyclesQuery.error.message : null);

  // A load that finds no running cycle means the run is over.
  useEffect(() => {
    if (
      cyclesQuery.data &&
      !cyclesQuery.data.some((c) => c.status === 'analyzing')
    )
      runEnded();
  }, [cyclesQuery.data, runEnded]);

  const startAnalysis = useStartAnalysis();
  const stopAnalysis = useStopAnalysis();
  const deleteCycle = useDeleteAnalysisCycle({
    mutationConfig: { onError: (err) => setError(err.message) },
  });

  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [promptText, setPromptText] = useState<string | null>(null);
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const [promptViewMode, setPromptViewMode] = useState<'preview' | 'edit'>(
    'preview',
  );
  // Until someone picks a cycle, the latest completed or running one is open.
  const [expandedCycleId, setExpandedCycleId] = useState<
    string | null | undefined
  >(undefined);
  const latestCycleId =
    cycles.find((c) => c.status === 'completed' || c.status === 'analyzing')
      ?.id ?? null;
  const shownExpandedId =
    expandedCycleId === undefined ? latestCycleId : expandedCycleId;

  const handlePreviewPrompt = async () => {
    if (showPromptPreview && promptText) {
      setShowPromptPreview(false);
      return;
    }
    setLoadingPrompt(true);
    try {
      setPromptText(
        await queryClient.fetchQuery(
          getAnalysisPromptQueryOptions({ sessionId }),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPromptText(null);
    }
    setPromptViewMode('preview');
    setShowPromptPreview(true);
    setLoadingPrompt(false);
  };

  const handleRunAnalysis = (customPrompt?: string) => {
    beginRun();
    startAnalysis.mutate(
      { sessionId, model, customPrompt: customPrompt || undefined },
      {
        onSuccess: (cycle) => {
          runStarted(cycle.id);
          setExpandedCycleId(cycle.id);
        },
        onError: (err) => runEnded(err.message),
      },
    );
  };

  const handleStop = () => {
    if (!activeCycleId) return;
    setStopping(true);
    stopAnalysis.mutate(
      { sessionId, cycleId: activeCycleId },
      {
        onError: (err) => setError(err.message),
        onSettled: () => setStopping(false),
      },
    );
  };

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() =>
            handleRunAnalysis(
              showPromptPreview ? promptText || undefined : undefined,
            )
          }
          disabled={isAnalyzing}
          className={cn(
            'flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors',
            isAnalyzing
              ? 'bg-[var(--aw-bg-2)] text-[var(--aw-text-3)] cursor-not-allowed'
              : 'bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white',
          )}
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" /> Analyzing...
            </>
          ) : (
            <>
              <Sparkles className="h-3 w-3" /> Run AI Analysis
            </>
          )}
        </button>
        <ModelSelect value={model} onChange={setModel} disabled={isAnalyzing} />
        {isAnalyzing && (
          <StopButton onClick={handleStop} stopping={isStopping} />
        )}
        <button
          onClick={handlePreviewPrompt}
          disabled={loadingPrompt}
          className="flex items-center gap-1 px-2 py-2 rounded-md text-[10px] text-[var(--aw-text-2)] hover:text-[var(--aw-text-1)] transition-colors border border-[var(--aw-bg-3)] hover:border-[var(--aw-text-4)]"
        >
          {loadingPrompt ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : showPromptPreview ? (
            <EyeOff className="h-3 w-3" />
          ) : (
            <Eye className="h-3 w-3" />
          )}
          {showPromptPreview ? 'Hide Prompt' : 'Preview Prompt'}
        </button>
      </div>

      {shownError && (
        <div className="p-3 rounded-md border border-[var(--aw-red)]/30 bg-[var(--aw-red)]/10 text-xs text-[var(--aw-red)]">
          {shownError}
          <button onClick={() => setError(null)} className="ml-2 underline">
            dismiss
          </button>
        </div>
      )}

      {/* Prompt Preview */}
      {showPromptPreview && promptText && (
        <div className="rounded-md border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)]">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--aw-bg-2)]">
            <span className="text-[10px] text-[var(--aw-text-2)] flex-1">
              Analysis Prompt
            </span>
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
            <span className="text-[10px] text-[var(--aw-text-4)] font-mono tabular-nums shrink-0">
              {promptText.length.toLocaleString()} chars
            </span>
            <button
              onClick={() => handleRunAnalysis(promptText)}
              disabled={isAnalyzing}
              className="flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white disabled:opacity-50 shrink-0"
            >
              <Play className="h-2.5 w-2.5" /> Run
            </button>
          </div>
          {promptViewMode === 'preview' ? (
            <div className="px-4 py-3 overflow-y-auto max-h-[500px]">
              <MarkdownRenderer content={promptText} size="sm" />
            </div>
          ) : (
            <textarea
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              className="w-full p-3 bg-transparent text-[10px] text-[var(--aw-text-1)] font-mono resize-y min-h-[200px] max-h-[500px] outline-none"
              rows={15}
            />
          )}
        </div>
      )}

      {/* Analysis Cycles */}
      {(cycles.length > 0 || isAnalyzing) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] text-[var(--aw-text-2)] uppercase tracking-wide">
              Analysis History
            </h4>
            {cycles.length > 0 && (
              <span className="text-[10px] text-[var(--aw-text-4)]">
                {cycles.length} cycle{cycles.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>
          {cycles.map((cycle) => (
            <CycleCard
              key={cycle.id}
              cycle={cycle}
              sessionId={sessionId}
              isExpanded={shownExpandedId === cycle.id}
              onToggle={() =>
                setExpandedCycleId(
                  shownExpandedId === cycle.id ? null : cycle.id,
                )
              }
              onDelete={() =>
                deleteCycle.mutate({ sessionId, cycleId: cycle.id })
              }
              liveStreamEntries={
                cycle.status === 'analyzing' ? streamEntries : []
              }
              isLive={cycle.status === 'analyzing' && isAnalyzing}
              onAddFeedback={onAddFeedback}
            />
          ))}
        </div>
      )}
    </div>
  );
}
