'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  SkillGrowthOpportunity,
  PhaseGrowthOpportunity,
} from '@/types/skills';
import { Field, CalloutField } from './analysis-fields';

export function GrowthOpportunityCard({ op }: { op: SkillGrowthOpportunity }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-l-2 border-l-[var(--aw-green)] bg-[var(--aw-green)]/5 rounded-r overflow-hidden">
      <button
        className="w-full flex items-center gap-2 p-3 hover:bg-[var(--aw-bg-1)]/50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        {op.impact && (
          <span className="text-[10px] uppercase font-semibold tracking-wider text-[var(--aw-text-2)] shrink-0 w-14">
            {op.impact}
          </span>
        )}
        <span className="text-xs font-medium text-[var(--aw-text-0)] flex-1">
          {op.title}
        </span>
        {op.sourceDocument && (
          <span
            className="text-[9px] text-[var(--aw-text-4)] font-mono shrink-0 truncate max-w-[140px]"
            title={
              op.sourceEvidence
                ? `${op.sourceDocument} — ${op.sourceEvidence}`
                : op.sourceDocument
            }
          >
            {op.sourceDocument}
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
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)] p-2.5">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--aw-text-3)] mb-1">
                Current state
              </div>
              <div className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
                {op.currentState}
              </div>
            </div>
            <div className="rounded border border-[var(--aw-green)]/25 bg-[var(--aw-green)]/5 p-2.5">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--aw-green)] mb-1">
                Target state
              </div>
              <div className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
                {op.targetState}
              </div>
            </div>
          </div>

          {op.sourceEvidence && (
            <Field label="Source evidence">{op.sourceEvidence}</Field>
          )}
          <Field label="Why it matters">{op.rationale}</Field>
          <Field label="SDLC impact">{op.sdlcImpact}</Field>
          <CalloutField label="Suggested change">
            {op.suggestedChange}
          </CalloutField>
        </div>
      )}
    </div>
  );
}

export function PhaseGrowthOpportunityCard({
  op,
}: {
  op: PhaseGrowthOpportunity;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-l-2 border-l-[var(--aw-blue)] bg-[var(--aw-blue)]/5 rounded-r overflow-hidden">
      <button
        className="w-full flex items-center gap-2 p-3 hover:bg-[var(--aw-bg-1)]/50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        {op.impact && (
          <span className="text-[10px] uppercase font-semibold tracking-wider text-[var(--aw-text-2)] shrink-0 w-14">
            {op.impact}
          </span>
        )}
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--aw-blue)]/15 text-[var(--aw-blue)] shrink-0">
          {op.phase}
        </span>
        <span className="text-xs font-medium text-[var(--aw-text-0)] flex-1">
          {op.title}
        </span>
        {op.sourceDocument && (
          <span
            className="text-[9px] text-[var(--aw-text-4)] font-mono shrink-0 truncate max-w-[140px]"
            title={
              op.sourceEvidence
                ? `${op.sourceDocument} — ${op.sourceEvidence}`
                : op.sourceDocument
            }
          >
            {op.sourceDocument}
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
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)] p-2.5">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--aw-text-3)] mb-1">
                This skill contributes today
              </div>
              <div className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
                {op.currentContribution}
              </div>
            </div>
            <div className="rounded border border-[var(--aw-green)]/25 bg-[var(--aw-green)]/5 p-2.5">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--aw-green)] mb-1">
                After this skill&apos;s growth opportunities
              </div>
              <div className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
                {op.afterSkillImprovements}
              </div>
            </div>
          </div>

          <div className="rounded border border-[var(--aw-orange-bright)]/25 bg-[var(--aw-orange-bright)]/5 p-2.5">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--aw-orange-bright)] mb-1">
              Remaining phase gap
            </div>
            <div className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
              {op.remainingGap}
            </div>
          </div>

          {op.sourceEvidence && (
            <Field label="Source evidence">{op.sourceEvidence}</Field>
          )}
          <Field label="Why this skill can't own it">{op.whyOutOfScope}</Field>
          <CalloutField label="Recommended next capability">
            {op.recommendedNextCapability}
          </CalloutField>
        </div>
      )}
    </div>
  );
}
