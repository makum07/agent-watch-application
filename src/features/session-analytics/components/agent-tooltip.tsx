'use client';

import { getAgentDisplay, getStatusDisplay } from '@/lib/agent-display';
import { formatDuration, formatTokens } from '@/lib/utils';
import {
  LABEL_WIDTH,
  HEADER_HEIGHT,
  type AgentTooltipData,
} from './execution-timeline';

export function AgentTooltip({
  tooltip,
  canvasWidth,
}: {
  tooltip: AgentTooltipData;
  canvasWidth: number;
}) {
  const { agent, barLeft, barTop, barWidth } = tooltip;
  const { name, color } = getAgentDisplay(agent);
  const tipWidth = 220;
  const barCenter =
    LABEL_WIDTH + Math.max(barLeft, 0) + Math.min(barWidth, canvasWidth) / 2;
  const left = Math.max(
    8,
    Math.min(
      barCenter - tipWidth / 2,
      canvasWidth + LABEL_WIDTH - tipWidth - 8,
    ),
  );
  const top = HEADER_HEIGHT + barTop - 4;

  return (
    <div
      className="absolute pointer-events-none z-50 bg-[var(--aw-bg-1)] border border-[var(--aw-bg-3)] rounded-lg shadow-xl px-3 py-2.5"
      style={{ left, top, width: tipWidth, transform: 'translateY(-100%)' }}
    >
      <div className="flex items-center gap-1.5 mb-2">
        <div
          className="w-2 h-2 rounded-sm"
          style={{ backgroundColor: color.text }}
        />
        <span className="text-xs font-semibold text-[var(--aw-text-0)] truncate flex-1">
          {name}
        </span>
        {(() => {
          const st = getStatusDisplay(agent);
          return (
            <span
              className="text-[9px] px-1 rounded font-medium"
              style={{ color: st.hex, backgroundColor: `${st.hex}1a` }}
              title={st.title}
            >
              {st.label}
            </span>
          );
        })()}
      </div>
      <div className="grid grid-cols-2 gap-x-3 text-[11px]">
        <span className="text-[var(--aw-text-3)]">Duration</span>
        <span className="text-[var(--aw-text-1)] text-right">
          {formatDuration(agent.durationMs)}
        </span>
        <span className="text-[var(--aw-text-3)]">Tokens</span>
        <span className="text-[var(--aw-text-1)] text-right">
          {formatTokens(agent.tokenUsage.total)}
        </span>
        <span className="text-[var(--aw-text-3)]">Messages</span>
        <span className="text-[var(--aw-text-1)] text-right">
          {agent.messageCount}
        </span>
        {agent.toolCalls.length > 0 && (
          <>
            <span className="text-[var(--aw-text-3)]">Tools</span>
            <span className="text-[var(--aw-text-1)] text-right">
              {agent.toolCalls.reduce((s, t) => s + t.count, 0)}
            </span>
          </>
        )}
      </div>
      {agent.model && (
        <div className="mt-1.5 pt-1.5 border-t border-[var(--aw-bg-2)] text-[10px] font-mono text-[var(--aw-text-4)]">
          {agent.model.replace('claude-', '')}
        </div>
      )}
      <div className="mt-1 text-[10px] text-[var(--aw-blue)]">
        Click to open
      </div>
    </div>
  );
}
