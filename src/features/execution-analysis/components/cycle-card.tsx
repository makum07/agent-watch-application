'use client';

import type { AddFeedback } from '../types/add-feedback';
import { useState } from 'react';
import {
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Trash2,
  FileText,
  MessageSquare,
  Clock,
  ListChecks,
  TrendingUp,
  Target,
} from 'lucide-react';
import { cn, formatDuration } from '@/lib/utils';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { CollapsibleStreamLog } from '@/components/shared/collapsible-stream-log';
import { CopyableSessionId } from '@/components/shared/copyable-session-id';
import {
  MetaChip,
  CycleSectionHeader,
  CycleSectionLabel,
  SEVERITY_COLOR,
} from '@/components/shared/cycle-section';
import type { ExecutionAnalysisCycle } from '@/types/analytics';
import type { StreamEntry } from '@/types/feedback';
import { STATUS_META } from '../utils/analysis-labels';
import { ExecutionFindingCard } from './execution-finding-card';
import { OutcomeFindingCard } from './outcome-finding-card';
import { EnhancementOpportunityCard } from './enhancement-opportunity-card';

export function CycleCard({
  cycle,
  sessionId,
  isExpanded,
  onToggle,
  onDelete,
  liveStreamEntries,
  isLive,
  onAddFeedback,
}: {
  cycle: ExecutionAnalysisCycle;
  sessionId: string;
  isExpanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  liveStreamEntries: import('@/types/feedback').StreamEntry[];
  isLive: boolean;
  onAddFeedback: AddFeedback;
}) {
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [showStream, setShowStream] = useState(isLive);

  // Open the log when the cycle goes live (React's "adjust state when a prop changes" pattern).
  const [wasLive, setWasLive] = useState(isLive);
  if (isLive !== wasLive) {
    setWasLive(isLive);
    if (isLive) setShowStream(true);
  }

  const s = STATUS_META[cycle.status] ?? STATUS_META.pending;

  const handleCopy = async () => {
    if (cycle.analysisResponse) {
      await navigator.clipboard.writeText(cycle.analysisResponse);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const date = new Date(cycle.createdAt).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const hasStreamLog =
    (cycle.streamEntries && cycle.streamEntries.length > 0) || isLive;
  const streamLabel = isLive
    ? 'Live Stream'
    : hasStreamLog
      ? 'Activity Log'
      : 'Response';
  const entryCount = isLive
    ? liveStreamEntries.length
    : (cycle.streamEntries?.length ?? 0);

  // At-a-glance stats so the collapsed row is informative on its own —
  // you shouldn't have to expand a cycle just to see what it found.
  const recCount = cycle.executionFindings?.length ?? 0;
  const outcomeCount = cycle.outcomeFindings?.length ?? 0;
  const enhCount = cycle.enhancementOpportunities?.length ?? 0;
  const severityCounts: Record<string, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const r of cycle.executionFindings ?? []) {
    const sev = r.severity ?? 'medium';
    severityCounts[sev] = (severityCounts[sev] ?? 0) + 1;
  }
  const durationMs = cycle.completedAt
    ? new Date(cycle.completedAt).getTime() -
      new Date(cycle.createdAt).getTime()
    : null;

  return (
    <div
      className={cn(
        'rounded border overflow-hidden transition-colors',
        cycle.status === 'analyzing'
          ? 'border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)] ring-1 ring-[var(--aw-blue)]/20'
          : 'border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)]',
      )}
    >
      {/* Header — actions reveal on hover instead of a permanent extra row */}
      <div
        className="group cursor-pointer hover:bg-[var(--aw-bg-2)]/30 transition-colors"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2 px-3 pt-2">
          <span className="text-[11px] font-bold text-[var(--aw-text-0)] shrink-0">
            #{cycle.cycleNumber}
          </span>

          <Sparkles className="h-3 w-3 text-[var(--aw-purple)] shrink-0" />

          <span
            className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
            style={{ color: s.color, background: `${s.color}18` }}
          >
            {s.label}
          </span>

          {cycle.model && (
            <span
              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--aw-bg-3)] text-[var(--aw-text-2)] shrink-0"
              title="Model the CLI actually ran with"
            >
              {cycle.model}
            </span>
          )}

          {cycle.cliSessionId && (
            <CopyableSessionId sessionId={cycle.cliSessionId} />
          )}

          <span className="flex-1" />

          <span className="hidden group-hover:flex items-center gap-0.5 shrink-0">
            {cycle.analysisResponse && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy();
                }}
                className="p-1 rounded text-[var(--aw-text-3)] hover:text-[var(--aw-text-0)] hover:bg-[var(--aw-bg-2)] transition-colors"
                title="Copy response"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-[var(--aw-green)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="p-1 rounded text-[var(--aw-text-3)] hover:text-[var(--aw-red-bright)] hover:bg-[var(--aw-red-bright)]/10 transition-colors"
              title="Delete this cycle"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </span>

          <span className="text-[10px] text-[var(--aw-text-4)] shrink-0">
            {date}
          </span>

          {isExpanded ? (
            <ChevronDown className="h-3 w-3 text-[var(--aw-text-4)] shrink-0" />
          ) : (
            <ChevronRight className="h-3 w-3 text-[var(--aw-text-4)] shrink-0" />
          )}
        </div>

        {/* Meta strip — glanceable summary without expanding */}
        <div className="flex items-center gap-3 px-3 pb-2 pt-1 text-[10px] text-[var(--aw-text-3)]">
          {recCount > 0 ? (
            <>
              <MetaChip icon={<ListChecks />}>
                {recCount} execution finding{recCount !== 1 ? 's' : ''}
              </MetaChip>
              {(['critical', 'high', 'medium', 'low'] as const)
                .filter((sev) => severityCounts[sev] > 0)
                .map((sev) => (
                  <span
                    key={sev}
                    className="font-mono shrink-0"
                    style={{ color: SEVERITY_COLOR[sev] }}
                  >
                    {severityCounts[sev]} {sev}
                  </span>
                ))}
            </>
          ) : cycle.status === 'completed' ? (
            <MetaChip icon={<ListChecks />}>No execution findings</MetaChip>
          ) : null}
          {outcomeCount > 0 && (
            <MetaChip icon={<Target />}>
              {outcomeCount} outcome finding{outcomeCount !== 1 ? 's' : ''}
            </MetaChip>
          )}
          {enhCount > 0 && (
            <MetaChip icon={<TrendingUp />}>
              {enhCount} enhancement{enhCount !== 1 ? 's' : ''}
            </MetaChip>
          )}
          {entryCount > 0 && (
            <MetaChip icon={<MessageSquare />}>
              {entryCount} event{entryCount !== 1 ? 's' : ''}
            </MetaChip>
          )}
          {durationMs !== null && durationMs > 0 && (
            <MetaChip icon={<Clock />}>{formatDuration(durationMs)}</MetaChip>
          )}
        </div>
      </div>

      {/* Expanded content — one consistent section shape throughout */}
      {isExpanded && (
        <div className="border-t border-[var(--aw-bg-2)] divide-y divide-[var(--aw-bg-2)]">
          <div>
            <CycleSectionHeader
              icon={<FileText />}
              label="Analysis Prompt"
              open={showPrompt}
              onToggle={() => setShowPrompt((v) => !v)}
              trailing={`${cycle.analysisPrompt.length.toLocaleString()} chars`}
            />
            {showPrompt && (
              <div className="px-3 pb-3 bg-[var(--aw-bg-0)]/40">
                <pre className="text-[10px] text-[var(--aw-text-2)] whitespace-pre-wrap max-h-40 overflow-y-auto font-mono bg-[var(--aw-bg-0)] p-2.5 rounded border border-[var(--aw-bg-2)] leading-relaxed">
                  {cycle.analysisPrompt}
                </pre>
              </div>
            )}
          </div>

          {/* Stream / Response log */}
          <div>
            <CycleSectionHeader
              icon={
                isLive ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <MessageSquare />
                )
              }
              label={streamLabel}
              open={showStream}
              onToggle={() => setShowStream((v) => !v)}
              trailing={
                entryCount > 0
                  ? `${entryCount} event${entryCount !== 1 ? 's' : ''}`
                  : undefined
              }
            />
            {showStream && (
              <div className="px-3 pb-3 bg-[var(--aw-bg-0)]/40">
                {isLive ? (
                  <CollapsibleStreamLog
                    entries={liveStreamEntries}
                    sessionId={sessionId}
                    isLive
                    loadingLabel="Starting analysis session..."
                  />
                ) : cycle.streamEntries && cycle.streamEntries.length > 0 ? (
                  <CollapsibleStreamLog
                    entries={cycle.streamEntries}
                    sessionId={sessionId}
                  />
                ) : cycle.analysisResponse ? (
                  <div className="max-h-[420px] overflow-y-auto pr-0.5">
                    <MarkdownRenderer
                      content={cycle.analysisResponse}
                      size="sm"
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--aw-text-4)]">
                    No response captured
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Execution findings — the primary payload of a cycle, always shown when present */}
          {recCount > 0 && (
            <div>
              <CycleSectionLabel
                icon={<ListChecks />}
                label="Execution Findings"
                count={recCount}
                tooltip="Places where the agent didn't do what its instructions told it to do."
              />
              <div className="px-3 pb-3 space-y-1.5">
                {cycle.executionFindings!.map((rec, i) => (
                  <ExecutionFindingCard
                    key={i}
                    rec={rec}
                    sessionId={sessionId}
                    onAddFeedback={onAddFeedback}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Outcome findings — agents that complied but whose deliverable still fell short */}
          {outcomeCount > 0 && (
            <div>
              <CycleSectionLabel
                icon={<Target />}
                label="Outcome Findings"
                count={outcomeCount}
                tooltip="The agent followed its instructions, but was what it actually produced good enough? This looks at the result itself, not how it got there."
              />
              <div className="px-3 pb-3 space-y-1.5">
                {cycle.outcomeFindings!.map((finding, i) => (
                  <OutcomeFindingCard
                    key={i}
                    finding={finding}
                    sessionId={sessionId}
                    onAddFeedback={onAddFeedback}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Enhancement opportunities — agents that fully complied but could still get a better result */}
          {enhCount > 0 && (
            <div>
              <CycleSectionLabel
                icon={<TrendingUp />}
                label="Enhancement Opportunities"
                count={enhCount}
                tooltip="Ideas for making the instructions better next time — even when this run had no problems at all."
              />
              <div className="px-3 pb-3 space-y-1.5">
                {cycle.enhancementOpportunities!.map((opp, i) => (
                  <EnhancementOpportunityCard
                    key={i}
                    opp={opp}
                    sessionId={sessionId}
                    onAddFeedback={onAddFeedback}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
