'use client';

import Link from 'next/link';
import { Clock, CheckCircle } from 'lucide-react';
import { cn, formatRelativeTime } from '@/lib/utils';
import type { SkillFeedbackItem, ImprovementCycle } from '@/types/skills';

export function FeedbackItemCard({
  item,
  addressedByCycle,
}: {
  item: SkillFeedbackItem;
  addressedByCycle?: ImprovementCycle;
}) {
  const isClosed = !!addressedByCycle;

  return (
    <div
      className={cn(
        'rounded-lg border bg-[var(--aw-bg-1)] p-3',
        isClosed
          ? 'border-green-400/20'
          : 'border-[var(--aw-orange-bright)]/20',
      )}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <div
          className="h-2 w-2 rounded-full shrink-0"
          style={{ backgroundColor: item.categoryColor }}
        />
        <span className="text-[11px] font-medium text-[var(--aw-text-1)]">
          {item.categoryLabel}
        </span>
        <span className="text-[10px] text-[var(--aw-text-4)]">&middot;</span>
        <Link
          href={`/session/${item.sessionId}/workspace`}
          className="text-[11px] font-mono text-[var(--aw-blue)] hover:underline"
        >
          {item.sessionId}
        </Link>
        <span className="text-[10px] text-[var(--aw-text-4)]">&middot;</span>
        <span className="text-[11px] text-[var(--aw-text-3)]">
          {item.agentName}
        </span>
        <span className="text-[10px] text-[var(--aw-text-3)] ml-auto flex items-center gap-1">
          <Clock className="h-2.5 w-2.5" />
          {formatRelativeTime(item.createdAt)}
        </span>
      </div>
      <p className="text-xs text-[var(--aw-text-1)] leading-relaxed">
        {item.text}
      </p>
      {isClosed && addressedByCycle && (
        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-green-400/70">
          <CheckCircle className="h-2.5 w-2.5" />
          Addressed in Improvement Cycle #{addressedByCycle.cycleNumber}
          {addressedByCycle.completedAt && (
            <span className="text-[var(--aw-text-4)]">
              &middot; {formatRelativeTime(addressedByCycle.completedAt)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
