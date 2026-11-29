'use client';

import { useState } from 'react';
import { Loader2, MessageSquare } from 'lucide-react';
import { type StreamEntry } from '@/types/feedback';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { CollapsibleStreamLog } from '@/components/shared/collapsible-stream-log';
import { CycleSectionHeader } from '@/components/shared/cycle-section';
import type { ImprovementCycle } from '@/types/feedback';

export function CycleResponseView({
  cycle,
  sessionId,
  streamEntries,
  pendingApprovals,
  onApprove,
  onDeny,
}: {
  cycle: ImprovementCycle;
  sessionId: string;
  streamEntries: StreamEntry[];
  pendingApprovals: Map<
    string,
    { toolName: string; toolInput: Record<string, unknown> }
  >;
  onApprove: (requestId: string) => void;
  onDeny: (requestId: string) => void;
}) {
  const [showLog, setShowLog] = useState(cycle.status === 'applying');
  const hasStreamLog =
    (cycle.streamEntries && cycle.streamEntries.length > 0) ||
    cycle.status === 'applying';
  const label =
    cycle.status === 'applying'
      ? 'Live Stream'
      : hasStreamLog
        ? 'Activity Log'
        : 'Response';
  const entryCount =
    cycle.status === 'applying'
      ? streamEntries.length
      : (cycle.streamEntries?.length ?? 0);

  return (
    <div>
      <CycleSectionHeader
        icon={
          cycle.status === 'applying' ? (
            <Loader2 className="animate-spin" />
          ) : (
            <MessageSquare />
          )
        }
        label={label}
        open={showLog}
        onToggle={() => setShowLog((v) => !v)}
        trailing={
          entryCount > 0
            ? `${entryCount} event${entryCount !== 1 ? 's' : ''}`
            : undefined
        }
      />
      {showLog && (
        <div className="px-3 pb-3 bg-[var(--aw-bg-0)]/40">
          {cycle.status === 'applying' ? (
            <CollapsibleStreamLog
              entries={streamEntries}
              sessionId={sessionId}
              pendingApprovals={pendingApprovals}
              onApprove={onApprove}
              onDeny={onDeny}
              isLive
            />
          ) : cycle.streamEntries && cycle.streamEntries.length > 0 ? (
            <CollapsibleStreamLog
              entries={cycle.streamEntries}
              sessionId={sessionId}
            />
          ) : cycle.claudeResponse ? (
            <div className="max-h-[420px] overflow-y-auto pr-0.5">
              <MarkdownRenderer content={cycle.claudeResponse} size="sm" />
            </div>
          ) : (
            <p className="text-[11px] text-[var(--aw-text-4)]">
              No response captured
            </p>
          )}
        </div>
      )}
    </div>
  );
}
