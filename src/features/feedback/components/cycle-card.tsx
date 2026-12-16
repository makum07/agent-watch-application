'use client';

import type { ImprovementCycle, StreamEntry } from '@/types/feedback';
import { useState } from 'react';
import {
  Trash2,
  ChevronDown,
  ChevronRight,
  FileText,
  RotateCcw,
  FileCode2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  ListChecks,
} from 'lucide-react';
import {
  MetaChip,
  CycleSectionHeader,
} from '@/components/shared/cycle-section';
import { cn, formatDuration } from '@/lib/utils';
import { FileRow } from './file-row';
import { TouchedFilesSummary } from './touched-files-summary';
import { CycleResponseView } from './cycle-response-view';
import { ReferencedFiles } from './referenced-files';
import { FileDiffViewer } from './file-diff-viewer';

const STATUS_META: Record<string, { label: string; color: string }> = {
  applying: { label: 'Applying…', color: 'var(--aw-blue)' },
  completed: { label: 'Completed', color: 'var(--aw-green)' },
  failed: { label: 'Failed', color: 'var(--aw-red-bright)' },
  cancelled: { label: 'Cancelled', color: 'var(--aw-text-3)' },
  rewound: { label: 'Rewound', color: 'var(--aw-text-3)' },
};

interface CycleCardProps {
  cycle: ImprovementCycle;
  sessionId: string;
  isLatest: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  onRewind: () => void;
  onDelete: () => void;
  streamEntries: StreamEntry[];
  pendingApprovals: Map<
    string,
    { toolName: string; toolInput: Record<string, unknown> }
  >;
  onApprove: (requestId: string) => void;
  onDeny: (requestId: string) => void;
}

export function CycleCard({
  cycle,
  sessionId,
  isLatest,
  isExpanded,
  onToggle,
  onRewind,
  onDelete,
  streamEntries,
  pendingApprovals,
  onApprove,
  onDeny,
}: CycleCardProps) {
  const [showPrompt, setShowPrompt] = useState(false);
  const s = STATUS_META[cycle.status] ?? STATUS_META.completed;
  const canExpand = cycle.status !== 'rewound';
  const canRewind = cycle.status === 'completed' || cycle.status === 'failed';

  const date = new Date(cycle.createdAt).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // At-a-glance stats so the collapsed row is informative on its own —
  // you shouldn't have to expand a cycle just to see whether it did anything.
  const touchedPaths = new Set<string>();
  for (const c of cycle.fileChanges ?? []) touchedPaths.add(c.filePath);
  for (const e of cycle.streamEntries ?? []) {
    if (e.kind === 'tool_use' && e.toolInput?.file_path)
      touchedPaths.add(String(e.toolInput.file_path));
  }
  const totalAdd = (cycle.fileChanges ?? []).reduce(
    (sum, c) => sum + c.additions,
    0,
  );
  const totalDel = (cycle.fileChanges ?? []).reduce(
    (sum, c) => sum + c.deletions,
    0,
  );
  const durationMs = cycle.completedAt
    ? new Date(cycle.completedAt).getTime() -
      new Date(cycle.createdAt).getTime()
    : null;

  const hasPrompt = cycle.generatedPrompt.length > 0;
  const hasFileChanges = !!cycle.fileChanges?.length;
  const hasTouchedFiles = !!cycle.streamEntries?.length;
  const hasFallbackRefs =
    !hasFileChanges && !hasTouchedFiles && !!cycle.claudeResponse;

  return (
    <div
      className={cn(
        'rounded border overflow-hidden transition-colors',
        cycle.status === 'rewound'
          ? 'border-[var(--aw-bg-2)] bg-[var(--aw-bg-0)] opacity-50'
          : isLatest
            ? 'border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)] ring-1 ring-[var(--aw-green)]/20'
            : 'border-[var(--aw-bg-2)] bg-[var(--aw-bg-1)]',
      )}
    >
      {/* ── Header — actions reveal on hover instead of a permanent extra row ── */}
      <div
        className={cn(
          'group',
          canExpand &&
            'cursor-pointer hover:bg-[var(--aw-bg-2)]/30 transition-colors',
        )}
        onClick={canExpand ? onToggle : undefined}
      >
        <div className="flex items-center gap-2 px-3 pt-2">
          <span className="text-[11px] font-bold text-[var(--aw-text-0)] shrink-0">
            #{cycle.cycleNumber}
          </span>

          <span
            className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
            style={{ color: s.color, background: `${s.color}18` }}
          >
            {s.label}
          </span>

          {isLatest && (
            <span
              className="text-[9px] font-bold uppercase tracking-wider shrink-0"
              style={{ color: 'var(--aw-green)' }}
            >
              Current
            </span>
          )}

          <span className="flex-1" />

          <span className="hidden group-hover:flex items-center gap-0.5 shrink-0">
            {canRewind && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRewind();
                }}
                className="p-1 rounded text-[var(--aw-text-3)] hover:text-[var(--aw-orange)] hover:bg-[var(--aw-orange)]/10 transition-colors"
                title="Rewind — restore conversation to before this cycle"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="p-1 rounded text-[var(--aw-text-3)] hover:text-[var(--aw-red-bright)] hover:bg-[var(--aw-red-bright)]/10 transition-colors"
              title="Delete this cycle record"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </span>

          <span className="text-[10px] text-[var(--aw-text-4)] shrink-0">
            {date}
          </span>

          {canExpand &&
            (isExpanded ? (
              <ChevronDown className="h-3 w-3 text-[var(--aw-text-4)] shrink-0" />
            ) : (
              <ChevronRight className="h-3 w-3 text-[var(--aw-text-4)] shrink-0" />
            ))}
        </div>

        {/* Meta strip — glanceable summary without expanding */}
        {canExpand && (
          <div className="flex items-center gap-3 px-3 pb-2 pt-1 text-[10px] text-[var(--aw-text-3)]">
            <MetaChip icon={<ListChecks />}>
              {cycle.feedbackIds.length} feedback item
              {cycle.feedbackIds.length !== 1 ? 's' : ''}
            </MetaChip>
            {touchedPaths.size > 0 && (
              <MetaChip icon={<FileCode2 />}>
                {touchedPaths.size} file{touchedPaths.size !== 1 ? 's' : ''}
              </MetaChip>
            )}
            {(totalAdd > 0 || totalDel > 0) && (
              <span className="flex items-center gap-1.5 font-mono shrink-0">
                {totalAdd > 0 && (
                  <span className="text-[var(--aw-green)]">+{totalAdd}</span>
                )}
                {totalDel > 0 && (
                  <span className="text-[var(--aw-red-bright)]">
                    −{totalDel}
                  </span>
                )}
              </span>
            )}
            {durationMs !== null && durationMs > 0 && (
              <MetaChip icon={<Clock />}>{formatDuration(durationMs)}</MetaChip>
            )}
            <span className="flex-1" />
            <MetaChip
              icon={
                cycle.permissionMode === 'skip' ? (
                  <ShieldAlert />
                ) : (
                  <ShieldCheck />
                )
              }
              color={
                cycle.permissionMode === 'skip' ? 'var(--aw-orange)' : undefined
              }
            >
              {cycle.permissionMode === 'skip'
                ? 'Permissions skipped'
                : 'Edit review'}
            </MetaChip>
          </div>
        )}
      </div>

      {/* ── Expanded content — one consistent section shape throughout ── */}
      {isExpanded && canExpand && (
        <div className="border-t border-[var(--aw-bg-2)] divide-y divide-[var(--aw-bg-2)]">
          {hasPrompt && (
            <div>
              <CycleSectionHeader
                icon={<FileText />}
                label="Generated Prompt"
                open={showPrompt}
                onToggle={() => setShowPrompt((v) => !v)}
                trailing={`${cycle.generatedPrompt.length.toLocaleString()} chars`}
              />
              {showPrompt && (
                <div className="px-3 pb-3 bg-[var(--aw-bg-0)]/40">
                  <pre className="text-[10px] text-[var(--aw-text-2)] whitespace-pre-wrap max-h-40 overflow-y-auto font-mono bg-[var(--aw-bg-0)] p-2.5 rounded border border-[var(--aw-bg-2)] leading-relaxed">
                    {cycle.generatedPrompt}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Files touched — extracted from stream entries (reads + writes) */}
          {hasTouchedFiles && (
            <TouchedFilesSummary
              entries={cycle.streamEntries!}
              sessionId={sessionId}
            />
          )}

          {/* File changes — structured diff, the primary payload of a cycle */}
          {hasFileChanges && (
            <FileDiffViewer
              changes={cycle.fileChanges!}
              sessionId={sessionId}
            />
          )}

          {/* Fallback: extract file references from response when no structured data */}
          {hasFallbackRefs && (
            <ReferencedFiles
              sessionId={sessionId}
              responseText={cycle.claudeResponse!}
            />
          )}

          {/* Response — collapsible stream log (live or persisted) */}
          <CycleResponseView
            cycle={cycle}
            sessionId={sessionId}
            streamEntries={streamEntries}
            pendingApprovals={pendingApprovals}
            onApprove={onApprove}
            onDeny={onDeny}
          />
        </div>
      )}
    </div>
  );
}

// ── FileRow — shared row shape for any "path + badges, expand to view" list ──
// (Files Touched, Files Referenced). Filename is the primary label; the full
// path is a muted, independently-truncated subtitle so long paths never blow
// out the row's layout the way a single truncate-flex-1 span can.
