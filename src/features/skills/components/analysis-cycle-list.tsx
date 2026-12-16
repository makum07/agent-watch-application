'use client';

import { Loader2, Trash2 } from 'lucide-react';
import { CopyableSessionId } from '@/components/shared/copyable-session-id';
import { cn } from '@/lib/utils';
import type { SkillAnalysisCycle } from '@/types/skills';
import { STATUS_CONFIG } from './analysis-status';

export function CycleList({
  cycles,
  selectedId,
  isAnalyzing,
  onSelect,
  onDelete,
}: {
  cycles: SkillAnalysisCycle[];
  selectedId: string | null;
  isAnalyzing: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="w-64 shrink-0 rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] overflow-y-auto">
      {cycles.length === 0 && isAnalyzing && (
        <div className="flex items-center gap-2 px-3 py-3 text-[11px] text-[var(--aw-purple-light)]">
          <Loader2 className="h-3 w-3 animate-spin" /> Starting analysis…
        </div>
      )}
      {cycles.map((cycle) => (
        <CycleListItem
          key={cycle.id}
          cycle={cycle}
          isSelected={cycle.id === selectedId}
          onSelect={() => onSelect(cycle.id)}
          onDelete={() => onDelete(cycle.id)}
        />
      ))}
    </div>
  );
}

function CycleListItem({
  cycle,
  isSelected,
  onSelect,
  onDelete,
}: {
  cycle: SkillAnalysisCycle;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const status = STATUS_CONFIG[cycle.status] ?? STATUS_CONFIG.pending;
  const date = new Date(cycle.createdAt).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const recCount = cycle.recommendations?.length ?? 0;
  const growthCount = cycle.growthOpportunities?.length ?? 0;
  const phaseGrowthCount = cycle.phaseGrowthOpportunities?.length ?? 0;

  return (
    <div
      onClick={onSelect}
      className={cn(
        'group flex flex-col gap-1 px-3 py-2.5 border-b border-[var(--aw-bg-2)] cursor-pointer transition-colors',
        isSelected ? 'bg-[var(--aw-bg-2)]' : 'hover:bg-[var(--aw-bg-2)]/50',
      )}
      style={{ borderLeftWidth: '3px', borderLeftColor: status.color }}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-bold text-[var(--aw-text-0)] shrink-0">
          #{cycle.cycleNumber}
        </span>
        <span
          className="flex items-center gap-1 text-[9px] font-medium px-1.5 py-0.5 rounded shrink-0 whitespace-nowrap"
          style={{ color: status.color, background: `${status.color}18` }}
        >
          {status.icon}
          {status.label}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="ml-auto p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--aw-bg-3)] text-[var(--aw-text-4)] hover:text-[var(--aw-red-bright)] transition-opacity shrink-0"
          title="Delete cycle"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
      <div className="text-[10px] text-[var(--aw-text-4)] truncate">
        {cycle.triggerType === 'auto_threshold' ? 'Auto' : 'Manual'} · {date}
      </div>
      {(cycle.model || cycle.cliSessionId) && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {cycle.model && (
            <span
              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--aw-bg-3)] text-[var(--aw-text-2)] whitespace-nowrap shrink-0"
              title="Model the CLI actually ran with"
            >
              {cycle.model}
            </span>
          )}
          {cycle.cliSessionId && (
            <CopyableSessionId sessionId={cycle.cliSessionId} />
          )}
        </div>
      )}
      {(recCount > 0 || growthCount > 0 || phaseGrowthCount > 0) && (
        <div className="flex items-center gap-1.5">
          {recCount > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--aw-purple-light)]/10 text-[var(--aw-purple-light)]">
              {recCount} fix{recCount !== 1 ? 'es' : ''}
            </span>
          )}
          {growthCount > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--aw-green)]/10 text-[var(--aw-green)]">
              {growthCount} growth
            </span>
          )}
          {phaseGrowthCount > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--aw-blue)]/10 text-[var(--aw-blue)]">
              {phaseGrowthCount} phase
            </span>
          )}
        </div>
      )}
    </div>
  );
}
