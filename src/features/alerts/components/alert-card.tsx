'use client';

import {
  AlertTriangle,
  CheckCircle,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { ThresholdAlert } from '@/types/events';
import { fmtCost, fmtDuration, fmtTokens, stripTags } from '../utils/format';

function timeAgo(ts: number) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.round(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.round(diff / 3600000)}h ago`;
  return `${Math.round(diff / 86400000)}d ago`;
}

export function AlertCard({
  alert,
  onDismiss,
}: {
  alert: ThresholdAlert;
  onDismiss?: (id: string) => void;
}) {
  const title = stripTags(alert.title);
  const truncTitle = title.length > 70 ? title.slice(0, 67) + '…' : title;

  const isActive = alert.status === 'active';
  const thresholdLabel =
    alert.thresholdType === 'cost'
      ? `Cost threshold: ${fmtCost(alert.thresholdValue)}`
      : `Duration threshold: ${fmtDuration(alert.thresholdValue)}`;
  const actualLabel =
    alert.thresholdType === 'cost'
      ? fmtCost(alert.actualValue)
      : fmtDuration(alert.actualValue);

  return (
    <div
      className={cn(
        'border rounded-lg overflow-hidden',
        isActive ? 'border-destructive/50 bg-destructive/5' : 'border-border',
      )}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <div className="mt-0.5">
          {isActive ? (
            <AlertTriangle className="h-4 w-4 text-destructive" />
          ) : alert.status === 'resolved' ? (
            <CheckCircle className="h-4 w-4 text-green-500" />
          ) : (
            <XCircle className="h-4 w-4 text-muted-foreground" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Link
              href={`/session/${alert.sessionId}/workspace`}
              className="text-sm font-medium truncate hover:text-primary transition-colors"
            >
              {truncTitle}
            </Link>
            <Badge
              variant={isActive ? 'destructive' : 'secondary'}
              className="text-[10px] shrink-0"
            >
              {alert.status}
            </Badge>
          </div>

          <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
            <span>{thresholdLabel}</span>
            <span>·</span>
            <span className={isActive ? 'text-destructive font-medium' : ''}>
              actual: {actualLabel}
            </span>
            <span>·</span>
            <span>{alert.source}</span>
            <span>·</span>
            <span>{timeAgo(alert.createdAt)}</span>
          </div>

          <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
            <span>{fmtCost(alert.sessionCost)} cost</span>
            <span>·</span>
            <span>{fmtTokens(alert.sessionTokens)} tokens</span>
            <span>·</span>
            <span>{fmtDuration(alert.sessionDurationMs)} duration</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href={`/session/${alert.sessionId}/workspace`}
            className="p-1.5 rounded hover:bg-muted transition-colors"
            title="Open session workspace"
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
          </Link>
          {isActive && onDismiss && (
            <button
              onClick={() => onDismiss(alert.id)}
              className="text-xs px-2 py-1 rounded border border-border hover:bg-muted transition-colors text-muted-foreground"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
