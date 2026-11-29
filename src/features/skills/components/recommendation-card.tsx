'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AnalysisRecommendation } from '@/types/skills';
import { Field, CalloutField } from './analysis-fields';

const SEVERITY_COLORS: Record<string, string> = {
  critical: 'border-l-[var(--aw-red-bright)] bg-[var(--aw-red-bright)]/5',
  high: 'border-l-[var(--aw-orange-bright)] bg-[var(--aw-orange-bright)]/5',
  medium: 'border-l-[var(--aw-purple-light)] bg-[var(--aw-purple-light)]/5',
  low: 'border-l-[var(--aw-text-2)] bg-[var(--aw-text-2)]/5',
};

const CONFIDENCE_COLORS: Record<string, string> = {
  high: 'var(--aw-green)',
  medium: 'var(--aw-orange-bright)',
  low: 'var(--aw-text-4)',
};

export function RecommendationCard({ rec }: { rec: AnalysisRecommendation }) {
  const [expanded, setExpanded] = useState(false);
  const colorClass = SEVERITY_COLORS[rec.severity] ?? SEVERITY_COLORS.low;

  return (
    <div className={cn('border-l-2 rounded-r overflow-hidden', colorClass)}>
      <button
        className="w-full flex items-center gap-2 p-3 hover:bg-[var(--aw-bg-1)]/50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="text-[10px] uppercase font-semibold tracking-wider text-[var(--aw-text-2)] shrink-0 w-14">
          {rec.severity}
        </span>
        <span className="text-xs font-medium text-[var(--aw-text-0)] flex-1">
          {rec.title}
        </span>
        {rec.confidence && (
          <span
            className="text-[9px] uppercase font-medium tracking-wider shrink-0"
            style={{
              color: CONFIDENCE_COLORS[rec.confidence] ?? CONFIDENCE_COLORS.low,
            }}
            title="Confidence"
          >
            {rec.confidence} confidence
          </span>
        )}
        <ChevronRight
          className={cn(
            'h-3 w-3 text-[var(--aw-text-4)] shrink-0 transition-transform',
            expanded && 'rotate-90',
          )}
        />
      </button>
      {expanded && (
        <div className="px-3 pb-3 pt-2.5 space-y-3 border-t border-[var(--aw-bg-2)]">
          <Field label="Root cause">{rec.rootCause}</Field>

          <Field label="Affected component">
            <span className="font-mono text-[10px] text-[var(--aw-text-2)] bg-[var(--aw-bg-4)] px-1.5 py-0.5 rounded break-all">
              {rec.affectedComponent}
            </span>
          </Field>

          <CalloutField label="Proposed change">
            {rec.proposedChange}
          </CalloutField>

          {rec.evidence && rec.evidence.length > 0 && (
            <Field label={`Evidence (${rec.evidence.length})`}>
              <ul className="space-y-1.5">
                {rec.evidence.map((e, i) => (
                  <li
                    key={i}
                    className="pl-2.5 border-l-2 border-[var(--aw-bg-3)]"
                  >
                    {e}
                  </li>
                ))}
              </ul>
            </Field>
          )}

          {rec.selfCorrectionSignal && (
            <Field label="Self-correction signal">
              <span className="italic text-[var(--aw-text-2)]">
                {rec.selfCorrectionSignal}
              </span>
            </Field>
          )}
        </div>
      )}
    </div>
  );
}
