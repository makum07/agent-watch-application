'use client';

import Link from 'next/link';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  FileText,
  MessageSquare,
  Wand2,
} from 'lucide-react';
import { cn, formatRelativeTime } from '@/lib/utils';
import type { SkillFeedbackItem, ImprovementCycle } from '@/types/skills';
import { StatusBadge } from './improvement-status-badge';

export function ImprovementCycleCard({
  cycle,
  feedbackById,
  isExpanded,
  onToggle,
}: {
  cycle: ImprovementCycle;
  feedbackById: Map<string, SkillFeedbackItem>;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const duration = cycle.completedAt
    ? Math.round(
        (new Date(cycle.completedAt).getTime() -
          new Date(cycle.createdAt).getTime()) /
          1000,
      )
    : null;

  let fileChanges: Array<{ file: string; action: string }> | null = null;
  if (cycle.fileChanges) {
    try {
      fileChanges = JSON.parse(cycle.fileChanges);
    } catch {
      /* ignore */
    }
  }

  const resolvedFeedback = cycle.feedbackIds
    .map((id) => feedbackById.get(id))
    .filter((f): f is SkillFeedbackItem => f != null);

  return (
    <div className="rounded-lg border border-[var(--aw-green)]/30 bg-[var(--aw-bg-1)] overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full p-3 text-left hover:bg-[var(--aw-bg-5)] transition-colors"
      >
        <div className="flex items-center gap-2 mb-1">
          {isExpanded ? (
            <ChevronDown className="h-3 w-3 text-[var(--aw-text-2)] shrink-0" />
          ) : (
            <ChevronRight className="h-3 w-3 text-[var(--aw-text-2)] shrink-0" />
          )}
          <RefreshCw className="h-3 w-3 text-[var(--aw-green)] shrink-0" />
          <span className="text-[11px] font-medium text-[var(--aw-green)]">
            Improvement Cycle #{cycle.cycleNumber}
          </span>
          <StatusBadge status={cycle.status} />
          <Link
            href={`/session/${cycle.sessionId}/workspace`}
            onClick={(e) => e.stopPropagation()}
            className="text-[11px] font-mono text-[var(--aw-blue)] hover:underline"
          >
            {cycle.sessionId}
          </Link>
          <span className="text-[10px] text-[var(--aw-text-3)] ml-auto flex items-center gap-1">
            <Clock className="h-2.5 w-2.5" />
            {formatRelativeTime(cycle.createdAt)}
          </span>
        </div>
        <div className="flex items-center gap-3 ml-5 text-xs text-[var(--aw-text-2)]">
          <span>
            {cycle.feedbackIds.length} feedback item
            {cycle.feedbackIds.length !== 1 ? 's' : ''} addressed
          </span>
          {duration !== null && (
            <span>
              &middot;{' '}
              {duration < 60 ? `${duration}s` : `${Math.round(duration / 60)}m`}
            </span>
          )}
          {fileChanges && (
            <span>
              &middot; {fileChanges.length} file
              {fileChanges.length !== 1 ? 's' : ''} changed
            </span>
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-[var(--aw-bg-2)]">
          {/* Feedback addressed */}
          {resolvedFeedback.length > 0 && (
            <div className="p-3 border-b border-[var(--aw-bg-2)]">
              <div className="flex items-center gap-1.5 mb-2">
                <MessageSquare className="h-3 w-3 text-[var(--aw-blue)]" />
                <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wide">
                  Feedback Addressed
                </span>
              </div>
              <div className="space-y-2">
                {resolvedFeedback.map((fb) => (
                  <div
                    key={fb.id}
                    className="flex gap-2 bg-[var(--aw-bg-0)] rounded p-2.5"
                  >
                    <div
                      className="h-2 w-2 rounded-full mt-1 shrink-0"
                      style={{ backgroundColor: fb.categoryColor }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-medium text-[var(--aw-text-1)]">
                          {fb.categoryLabel}
                        </span>
                        <span className="text-[10px] text-[var(--aw-text-4)]">
                          &middot;
                        </span>
                        <span className="text-[10px] text-[var(--aw-text-3)]">
                          {fb.agentName}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--aw-text-2)] leading-relaxed">
                        {fb.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Generated prompt */}
          <div className="p-3 border-b border-[var(--aw-bg-2)]">
            <div className="flex items-center gap-1.5 mb-2">
              <FileText className="h-3 w-3 text-[var(--aw-text-2)]" />
              <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wide">
                Generated Prompt
              </span>
            </div>
            <pre className="text-xs text-[var(--aw-text-1)] bg-[var(--aw-bg-0)] rounded p-3 overflow-x-auto max-h-[200px] overflow-y-auto whitespace-pre-wrap leading-relaxed">
              {cycle.generatedPrompt}
            </pre>
          </div>

          {/* Claude response */}
          {cycle.claudeResponse && (
            <div className="p-3 border-b border-[var(--aw-bg-2)]">
              <div className="flex items-center gap-1.5 mb-2">
                <Wand2 className="h-3 w-3 text-primary" />
                <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wide">
                  Claude Response
                </span>
              </div>
              <pre className="text-xs text-[var(--aw-text-1)] bg-[var(--aw-bg-0)] rounded p-3 overflow-x-auto max-h-[300px] overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {cycle.claudeResponse}
              </pre>
            </div>
          )}

          {/* File changes */}
          {fileChanges && fileChanges.length > 0 && (
            <div className="p-3">
              <div className="flex items-center gap-1.5 mb-2">
                <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wide">
                  File Changes
                </span>
              </div>
              <div className="space-y-1">
                {fileChanges.map((fc, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded text-[10px]',
                        fc.action === 'created' &&
                          'bg-green-400/10 text-green-400',
                        fc.action === 'modified' &&
                          'bg-yellow-400/10 text-yellow-400',
                        fc.action === 'deleted' && 'bg-red-400/10 text-red-400',
                      )}
                    >
                      {fc.action}
                    </span>
                    <span className="text-[var(--aw-text-1)] font-mono truncate">
                      {fc.file}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* No response (failed/pending) */}
          {!cycle.claudeResponse && cycle.status === 'failed' && (
            <div className="p-3 text-xs text-red-400/70">
              This improvement cycle failed without producing a response.
            </div>
          )}
          {!cycle.claudeResponse && cycle.status === 'pending' && (
            <div className="p-3 text-xs text-[var(--aw-text-2)]">
              This improvement cycle is pending execution.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
