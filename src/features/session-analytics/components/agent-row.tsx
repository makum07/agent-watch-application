'use client';

import { ChevronDown, GripVertical, CornerDownRight } from 'lucide-react';
import { cn, formatTokens, formatDuration } from '@/lib/utils';
import { getAgentDisplay, getStatusDisplay } from '@/lib/agent-display';
import type { Agent } from '@/types/session';
import { getDepthColor, getParentLabel } from '../utils/agent-tree';

export function AgentRow({
  agent,
  onOpen,
  isOrchestrator = false,
  depth = 0,
  agentMap,
  showParentLabel = false,
  hasChildren = false,
  isCollapsed = false,
  onToggle,
  subtreeTokens = 0,
  subtreeCount = 0,
  treeMode = false,
}: {
  agent: Agent;
  onOpen: (a: Agent) => void;
  isOrchestrator?: boolean;
  depth?: number;
  agentMap: Map<string, Agent>;
  showParentLabel?: boolean;
  hasChildren?: boolean;
  isCollapsed?: boolean;
  onToggle?: () => void;
  subtreeTokens?: number;
  subtreeCount?: number;
  treeMode?: boolean;
}) {
  const { name, shortName, color, initials } = getAgentDisplay(agent);

  const parentAgent = agent.parentId ? agentMap.get(agent.parentId) : null;

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('agentId', agent.id);
    e.dataTransfer.setData('agentLabel', shortName);
    e.dataTransfer.effectAllowed = 'move';
  };

  const paddingLeft = treeMode
    ? 6 + depth * 16 + (depth > 0 ? 14 : 0)
    : isOrchestrator
      ? 8
      : 8 + depth * 12;

  const depthColor = getDepthColor(agent.depth);

  return (
    <div
      className={cn(
        'border-b border-sidebar',
        isOrchestrator &&
          !treeMode &&
          'border-b-2 border-b-sidebar-border mb-1',
      )}
    >
      <div
        className="group flex items-center gap-1.5 py-2 pr-2 hover:bg-sidebar-accent/80 cursor-grab active:cursor-grabbing select-none transition-colors"
        style={{ paddingLeft }}
        draggable
        onDragStart={handleDragStart}
        onClick={() => onOpen(agent)}
      >
        {/* Tree expand/collapse toggle */}
        {treeMode && hasChildren && (
          <button
            className="shrink-0 p-0.5 rounded hover:bg-sidebar-accent transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              onToggle?.();
            }}
          >
            <ChevronDown
              className={cn(
                'h-3 w-3 transition-transform',
                isCollapsed && '-rotate-90',
              )}
              style={{ color: depthColor }}
            />
          </button>
        )}
        {treeMode && !hasChildren && depth > 0 && (
          <div className="shrink-0 w-4" />
        )}

        {/* Depth connector line (sequence mode) */}
        {!treeMode && depth > 0 && (
          <div
            className="shrink-0 flex items-center self-stretch"
            style={{ width: 12, marginLeft: -8 }}
          >
            <div className="w-px h-full bg-sidebar-border" />
            <div className="w-2 h-px bg-sidebar-border" />
          </div>
        )}

        {/* Color avatar with depth ring */}
        <div className="relative shrink-0">
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center text-[10px] font-bold border"
            style={{
              backgroundColor: color.bg,
              color: color.text,
              borderColor: color.border,
            }}
          >
            {initials}
          </div>
          {/* Depth indicator dot */}
          {treeMode && depth > 0 && (
            <div
              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-sidebar"
              style={{ backgroundColor: depthColor }}
              title={`Depth ${depth}`}
            />
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="text-xs font-semibold text-sidebar-foreground leading-tight truncate min-w-0 flex-1"
              title={name}
            >
              {name}
            </span>
            {hasChildren && treeMode && (
              <span
                className="text-[9px] px-1 py-0 rounded font-mono shrink-0"
                style={{
                  color: depthColor,
                  backgroundColor: `${depthColor}15`,
                }}
                title={`${subtreeCount} descendant${subtreeCount !== 1 ? 's' : ''} · ${formatTokens(subtreeTokens)} total`}
              >
                {subtreeCount}
              </span>
            )}
            {(() => {
              // Compact status dot — never clips, and green/amber/red still flags issues at a glance.
              const st = getStatusDisplay(agent);
              return (
                <span
                  className={cn(
                    'shrink-0 w-2 h-2 rounded-full',
                    st.tone === 'running' && 'animate-pulse',
                  )}
                  style={{ backgroundColor: st.hex }}
                  title={st.title}
                />
              );
            })()}
          </div>

          {/* Parent attribution — only in flat (Sequence/Search) views; the tree shows parentage structurally */}
          {showParentLabel && !treeMode && parentAgent && agent.depth > 0 && (
            <div className="flex items-center gap-1 mt-0.5">
              <CornerDownRight
                className="h-2.5 w-2.5 shrink-0"
                style={{ color: getDepthColor(Math.max(0, depth - 1)) }}
              />
              <span
                className="text-[9px] truncate"
                style={{ color: getDepthColor(Math.max(0, depth - 1)) }}
              >
                from {getParentLabel(parentAgent)}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 text-[10px] text-sidebar-foreground/80 mt-0.5 whitespace-nowrap overflow-hidden">
            <span className="font-mono shrink-0">
              {agent.model?.replace('claude-', '').slice(0, 12) || '—'}
            </span>
            <span className="shrink-0">
              {formatTokens(agent.tokenUsage.total)}
            </span>
            <span className="shrink-0">{formatDuration(agent.durationMs)}</span>
          </div>
        </div>

        <GripVertical className="h-3.5 w-3.5 text-sidebar-foreground/30 shrink-0 opacity-20 group-hover:opacity-100 transition-opacity" />
      </div>
    </div>
  );
}
