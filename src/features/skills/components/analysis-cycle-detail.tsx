'use client';

import { Loader2 } from 'lucide-react';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { CopyableSessionId } from '@/components/shared/copyable-session-id';
import { cn } from '@/lib/utils';
import type { SkillAnalysisCycle } from '@/types/skills';
import type { StreamEntry } from '@/types/feedback';
import { STATUS_CONFIG } from './analysis-status';
import { OverviewTab } from './analysis-overview-tab';
import { StreamLog } from './analysis-stream-log';

export type DetailTab = 'overview' | 'activity' | 'report' | 'prompt';

interface CycleDetailPanelProps {
  cycle: SkillAnalysisCycle | null;
  activeTab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
  isAnalyzing: boolean;
  liveStreamEntries: StreamEntry[];
  onApprove: () => void;
  editingFixPrompt: string | null;
  fixPromptText: string;
  onStartEditFixPrompt: (text: string) => void;
  onCancelEditFixPrompt: () => void;
  onFixPromptChange: (text: string) => void;
}

export function CycleDetailPanel({
  cycle,
  activeTab,
  onTabChange,
  isAnalyzing,
  liveStreamEntries,
  onApprove,
  editingFixPrompt,
  fixPromptText,
  onStartEditFixPrompt,
  onCancelEditFixPrompt,
  onFixPromptChange,
}: CycleDetailPanelProps) {
  if (!cycle) {
    return (
      <div className="flex-1 rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] flex items-center justify-center">
        {isAnalyzing ? (
          <div className="flex items-center gap-2 text-xs text-[var(--aw-purple-light)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Starting analysis…
          </div>
        ) : (
          <span className="text-xs text-[var(--aw-text-4)]">
            Select a cycle
          </span>
        )}
      </div>
    );
  }

  const isLiveNow =
    (cycle.status === 'analyzing' || cycle.status === 'applying') &&
    isAnalyzing;
  const isStaleAnalyzing =
    (cycle.status === 'analyzing' || cycle.status === 'applying') &&
    !isAnalyzing;
  const displayStatus = isStaleAnalyzing ? 'failed' : cycle.status;
  const status = STATUS_CONFIG[displayStatus] ?? STATUS_CONFIG.pending;
  const date = new Date(cycle.createdAt).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const streamEntries = isLiveNow
    ? liveStreamEntries
    : (cycle.streamEntries ?? []);
  const hasStream = streamEntries.length > 0 || isLiveNow;
  const hasReport = !!cycle.analysisResponse;
  const hasSummary =
    !!cycle.currentStatus ||
    (cycle.recommendations?.length ?? 0) > 0 ||
    (cycle.growthOpportunities?.length ?? 0) > 0 ||
    (cycle.phaseGrowthOpportunities?.length ?? 0) > 0 ||
    !!cycle.fixPrompt;

  const tabs: Array<{ key: DetailTab; label: string; show: boolean }> = [
    { key: 'overview', label: 'Overview', show: true },
    {
      key: 'activity',
      label: hasStream ? `Activity (${streamEntries.length})` : 'Activity',
      show: hasStream,
    },
    { key: 'report', label: 'Report', show: hasReport },
    { key: 'prompt', label: 'Prompt', show: true },
  ];
  const visibleTabs = tabs.filter((t) => t.show);
  const tab = visibleTabs.some((t) => t.key === activeTab)
    ? activeTab
    : 'overview';

  return (
    <div className="flex-1 min-w-0 rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[var(--aw-bg-2)] shrink-0">
        <span className="text-sm font-bold text-[var(--aw-text-0)]">
          Cycle #{cycle.cycleNumber}
        </span>
        <span
          className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded"
          style={{ color: status.color, background: `${status.color}18` }}
        >
          {status.icon}
          {status.label}
        </span>
        {cycle.model && (
          <span
            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--aw-bg-3)] text-[var(--aw-text-2)]"
            title="Model the CLI actually ran with"
          >
            {cycle.model}
          </span>
        )}
        {cycle.cliSessionId && (
          <CopyableSessionId
            sessionId={cycle.cliSessionId}
            className="flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--aw-bg-3)] text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] transition-colors shrink-0"
          />
        )}
        <span className="text-[11px] text-[var(--aw-text-4)] ml-auto">
          {cycle.triggerType === 'auto_threshold' ? 'Auto' : 'Manual'} · {date}
        </span>
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-1 px-3 pt-2 border-b border-[var(--aw-bg-2)] shrink-0">
        {visibleTabs.map((t) => (
          <button
            key={t.key}
            onClick={() => onTabChange(t.key)}
            className={cn(
              'text-[11px] font-medium px-2.5 py-1.5 rounded-t transition-colors border-b-2 -mb-px',
              tab === t.key
                ? 'border-[var(--aw-blue)] text-[var(--aw-text-0)]'
                : 'border-transparent text-[var(--aw-text-3)] hover:text-[var(--aw-text-0)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'overview' && (
          <OverviewTab
            cycle={cycle}
            hasSummary={hasSummary}
            onApprove={onApprove}
            editingFixPrompt={editingFixPrompt}
            fixPromptText={fixPromptText}
            onStartEditFixPrompt={onStartEditFixPrompt}
            onCancelEditFixPrompt={onCancelEditFixPrompt}
            onFixPromptChange={onFixPromptChange}
          />
        )}
        {tab === 'activity' && (
          <StreamLog entries={streamEntries} isLive={isLiveNow} />
        )}
        {tab === 'report' && cycle.analysisResponse && (
          <MarkdownRenderer content={cycle.analysisResponse} size="sm" />
        )}
        {tab === 'prompt' && (
          <pre className="text-[10px] text-[var(--aw-text-2)] whitespace-pre-wrap font-mono bg-[var(--aw-bg-4)] p-3 rounded border border-[var(--aw-bg-2)] leading-relaxed">
            {cycle.analysisPrompt}
          </pre>
        )}
      </div>
    </div>
  );
}
