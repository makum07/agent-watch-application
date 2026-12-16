'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Play, Loader2, FileText, Brain } from 'lucide-react';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { ModelSelect } from '@/components/shared/model-select';
import { StopButton } from '@/components/shared/stop-button';
import { cn } from '@/lib/utils';
import { useApproveSkillFix } from '../api/approve-skill-fix';
import { useDeleteSkillAnalysisCycle } from '../api/delete-skill-analysis-cycle';
import { useSkillAnalysisCycles } from '../api/get-skill-analysis-cycles';
import { getSkillAnalysisPromptQueryOptions } from '../api/get-skill-analysis-prompt';
import { useStartSkillAnalysis } from '../api/start-skill-analysis';
import { useStopSkillAnalysis } from '../api/stop-skill-analysis';
import { useSkillAnalysisEvents } from '../hooks/use-skill-analysis-events';
import { useSkillAnalysisRunStore } from '../stores/skill-analysis-run-store';
import { CycleList } from './analysis-cycle-list';
import { CycleDetailPanel, type DetailTab } from './analysis-cycle-detail';
import { ErrorBanner } from './error-banner';

interface AnalysisHistoryProps {
  skillId: string;
  sourceId?: string;
}

export function AnalysisHistory({ skillId, sourceId }: AnalysisHistoryProps) {
  const queryClient = useQueryClient();
  const run = useSkillAnalysisRunStore();
  // The run store holds one run; it shows here only when it is this skill's.
  const isAnalyzing = run.isAnalyzing && run.skillId === skillId;
  const streamEntries = run.skillId === skillId ? run.streamEntries : [];
  const { model, setModel, isStopping } = run;
  useSkillAnalysisEvents(skillId, sourceId);

  // Poll while a run is going — catches the end if the WebSocket drops its last event.
  const cyclesQuery = useSkillAnalysisCycles({
    skillId,
    sourceId,
    queryConfig: { refetchInterval: isAnalyzing ? 10_000 : false },
  });
  const cycles = useMemo(() => cyclesQuery.data ?? [], [cyclesQuery.data]);

  // A reload that finds no running cycle means this skill's run is over. Only new data
  // counts: when a run begins the list has not caught up yet.
  useEffect(() => {
    const current = useSkillAnalysisRunStore.getState();
    if (
      current.isAnalyzing &&
      current.skillId === skillId &&
      cyclesQuery.data &&
      !cyclesQuery.data.some(
        (c) => c.status === 'analyzing' || c.status === 'applying',
      )
    )
      current.runEnded();
  }, [cyclesQuery.data, skillId]);

  const startAnalysisMutation = useStartSkillAnalysis();
  const stopAnalysis = useStopSkillAnalysis();
  const approveFix = useApproveSkillFix();
  const deleteCycle = useDeleteSkillAnalysisCycle();
  const [previewError, setPreviewError] = useState<string | null>(null);
  const shownError =
    (run.skillId === skillId ? run.lastError : null) ??
    previewError ??
    deleteCycle.error?.message ??
    cyclesQuery.error?.message ??
    null;
  const dismissError = () => {
    run.setError(null);
    setPreviewError(null);
    deleteCycle.reset();
  };

  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [editingFixPrompt, setEditingFixPrompt] = useState<string | null>(null);
  const [fixPromptText, setFixPromptText] = useState('');

  // Prompt preview/edit flow
  const [promptStep, setPromptStep] = useState<'idle' | 'loading' | 'editing'>(
    'idle',
  );
  const [promptDraft, setPromptDraft] = useState('');
  const [promptViewMode, setPromptViewMode] = useState<'preview' | 'edit'>(
    'preview',
  );

  // The panel to show is derived, not synced via effect: an explicit pick
  // wins if it still exists in `cycles`; otherwise fall back to the newest
  // cycle, which also naturally recovers if the selected one gets deleted.
  const selectedCycle =
    (selectedCycleId
      ? cycles.find((c) => c.id === selectedCycleId)
      : undefined) ??
    cycles[0] ??
    null;

  const selectCycle = (cycleId: string) => {
    setSelectedCycleId(cycleId);
    setActiveTab('overview');
  };

  const handlePreview = async () => {
    setPromptStep('loading');
    setPreviewError(null);
    try {
      const p = await queryClient.fetchQuery(
        getSkillAnalysisPromptQueryOptions({ skillId, sourceId }),
      );
      setPromptDraft(p);
      setPromptViewMode('preview');
      setPromptStep('editing');
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
      setPromptStep('idle');
    }
  };

  const startAnalysis = (customPrompt?: string) => {
    run.beginRun(skillId);
    startAnalysisMutation.mutate(
      { skillId, sourceId, model, customPrompt },
      {
        onSuccess: (cycle) => {
          run.runStarted(cycle.id);
          setSelectedCycleId(cycle.id);
          setActiveTab('activity');
        },
        onError: (err) => run.runEnded(err.message),
      },
    );
  };

  const handleTrigger = () => {
    const customPrompt = promptStep === 'editing' ? promptDraft : undefined;
    setPromptStep('idle');
    startAnalysis(customPrompt);
  };

  const handleStop = () => {
    if (!run.activeCycleId) return;
    run.setStopping(true);
    stopAnalysis.mutate(
      { skillId, cycleId: run.activeCycleId, sourceId },
      {
        onError: (err) => run.setError(err.message),
        onSettled: () => run.setStopping(false),
      },
    );
  };

  const handleApprove = (cycleId: string) => {
    const fixPrompt = editingFixPrompt === cycleId ? fixPromptText : undefined;
    run.beginRun(skillId);
    run.runStarted(cycleId);
    approveFix.mutate(
      { skillId, cycleId, sourceId, model, fixPrompt },
      {
        onSuccess: () => setEditingFixPrompt(null),
        onError: (err) => run.runEnded(err.message),
      },
    );
  };

  const handleDelete = (cycleId: string) => {
    deleteCycle.mutate({ skillId, cycleId, sourceId });
  };

  // Prompt editor view
  if (promptStep === 'editing') {
    return (
      <div className="space-y-3">
        {/* Editor header */}
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-t-lg bg-[var(--aw-bg-1)] border border-[var(--aw-bg-3)]">
          <FileText className="h-3.5 w-3.5 text-[var(--aw-purple-light)] shrink-0" />
          <span className="text-xs font-semibold text-[var(--aw-text-0)] flex-1">
            Review & Edit Analysis Prompt
          </span>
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

        {/* Content */}
        {promptViewMode === 'preview' ? (
          <div className="px-4 py-3 bg-[var(--aw-bg-0)] border border-[var(--aw-bg-3)] rounded overflow-y-auto max-h-[500px]">
            <MarkdownRenderer content={promptDraft} size="sm" />
          </div>
        ) : (
          <textarea
            value={promptDraft}
            onChange={(e) => setPromptDraft(e.target.value)}
            className="w-full h-[500px] px-3 py-2.5 bg-[var(--aw-bg-0)] border border-[var(--aw-bg-3)] rounded text-[11px] text-[var(--aw-text-1)] font-mono leading-relaxed focus:outline-none focus:border-[var(--aw-purple-light)]/50 resize-y"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                handleTrigger();
              if (e.key === 'Escape') setPromptStep('idle');
            }}
          />
        )}

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleTrigger}
            disabled={!promptDraft.trim() || isAnalyzing}
            className="flex items-center gap-1.5 px-4 py-2 rounded bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] disabled:opacity-40 text-white text-xs font-semibold transition-colors"
          >
            {isAnalyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {isAnalyzing ? 'Analyzing...' : 'Run Analysis'}
          </button>
          <ModelSelect
            value={model}
            onChange={setModel}
            disabled={isAnalyzing}
          />
          {isAnalyzing && (
            <StopButton onClick={handleStop} stopping={isStopping} />
          )}
          <button
            onClick={() => setPromptStep('idle')}
            className="px-4 py-2 rounded border border-[var(--aw-bg-3)] text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] text-xs transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {shownError && (
        <ErrorBanner message={shownError} onDismiss={dismissError} />
      )}
      <div className="flex items-center justify-between">
        <span className="text-xs text-[var(--aw-text-2)]">
          {cycles.length} analysis cycle{cycles.length !== 1 ? 's' : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={handlePreview}
            disabled={isAnalyzing || promptStep === 'loading'}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-2)] hover:bg-[var(--aw-bg-3)] text-[var(--aw-text-1)] transition-colors font-medium disabled:opacity-50"
          >
            {promptStep === 'loading' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {promptStep === 'loading' ? 'Loading...' : 'Preview Prompt'}
          </button>
          <ModelSelect
            value={model}
            onChange={setModel}
            disabled={isAnalyzing}
          />
          <button
            onClick={() => startAnalysis()}
            disabled={isAnalyzing}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white transition-colors font-medium disabled:opacity-50"
          >
            {isAnalyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {isAnalyzing ? 'Analyzing...' : 'Quick Analysis'}
          </button>
          {isAnalyzing && (
            <StopButton onClick={handleStop} stopping={isStopping} />
          )}
        </div>
      </div>

      {cycles.length === 0 && !isAnalyzing ? (
        <div className="text-center py-12 text-[var(--aw-text-4)]">
          <Brain className="h-8 w-8 mx-auto mb-3 opacity-30" />
          <p className="text-xs font-medium text-[var(--aw-text-2)]">
            No analysis cycles yet
          </p>
          <p className="text-[11px] mt-1 text-[var(--aw-text-4)]">
            Click &quot;Preview Prompt&quot; to review the generated analysis
            prompt, or &quot;Quick Analysis&quot; to start immediately.
          </p>
        </div>
      ) : (
        <div className="flex gap-3 h-[640px]">
          <CycleList
            cycles={cycles}
            selectedId={selectedCycleId}
            isAnalyzing={isAnalyzing}
            onSelect={selectCycle}
            onDelete={handleDelete}
          />
          <CycleDetailPanel
            cycle={selectedCycle}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            isAnalyzing={isAnalyzing}
            liveStreamEntries={streamEntries}
            onApprove={() => selectedCycle && handleApprove(selectedCycle.id)}
            editingFixPrompt={editingFixPrompt}
            fixPromptText={fixPromptText}
            onStartEditFixPrompt={(text) => {
              if (!selectedCycle) return;
              setFixPromptText(text);
              setEditingFixPrompt(selectedCycle.id);
            }}
            onCancelEditFixPrompt={() => setEditingFixPrompt(null)}
            onFixPromptChange={setFixPromptText}
          />
        </div>
      )}
    </div>
  );
}
