'use client';

import { useState } from 'react';
import {
  ChevronRight,
  Check,
  MessageSquarePlus,
  TrendingUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFeedbackStore } from '@/store/feedback-store';
import { useSessionStore } from '@/store/session-store';
import { Field, CalloutField } from '@/components/shared/cycle-section';
import { resolveAgentById } from '@/lib/agent-display';
import { FEEDBACK_CATEGORIES, type FeedbackCategory } from '@/types/feedback';
import type { ExecutionEnhancementOpportunity } from '@/types/analytics';
import { humanizeLabel, CONFIDENCE_COLOR } from '../utils/analysis-labels';

export function EnhancementOpportunityCard({
  opp,
  sessionId,
}: {
  opp: ExecutionEnhancementOpportunity;
  sessionId: string;
}) {
  const addFeedback = useFeedbackStore((s) => s.addFeedback);
  const { agentMap } = useSessionStore();
  const [expanded, setExpanded] = useState(false);
  const [feedbackState, setFeedbackState] = useState<
    'idle' | 'adding' | 'added'
  >('idle');

  const validCategory = FEEDBACK_CATEGORIES.some(
    (c) => c.value === opp.feedbackCategory,
  )
    ? (opp.feedbackCategory as FeedbackCategory)
    : 'other';

  const targetAgent = resolveAgentById(agentMap, opp.agentId);
  const targetAgentName = targetAgent
    ? targetAgent.description?.slice(0, 60) ||
      targetAgent.subagentType ||
      targetAgent.type
    : null;

  const handleAddFeedback = async () => {
    if (!opp.agentId || !opp.feedbackText || feedbackState !== 'idle') return;
    setFeedbackState('adding');
    const created = await addFeedback({
      sessionId,
      agentId: targetAgent?.id ?? opp.agentId,
      agentName: targetAgentName,
      category: validCategory,
      text: opp.feedbackText,
    });
    setFeedbackState(created ? 'added' : 'idle');
  };

  const heading = opp.title || 'Enhancement opportunity';

  return (
    <div
      className="rounded-r border-l-2 overflow-hidden"
      style={{
        borderLeftColor: 'var(--aw-blue)',
        background: 'var(--aw-blue)0a',
      }}
    >
      <button
        className="w-full flex items-center gap-2 p-2.5 hover:bg-[var(--aw-bg-1)]/50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        <TrendingUp
          className="h-3 w-3 shrink-0"
          style={{ color: 'var(--aw-blue)' }}
        />
        <span
          className="text-[11px] font-medium text-[var(--aw-text-0)] flex-1 min-w-0"
          title={heading}
        >
          {heading}
        </span>
        {targetAgentName && (
          <span
            className="text-[9px] px-1 py-0.5 rounded bg-[var(--aw-bg-2)] text-[var(--aw-text-3)] shrink-0 truncate max-w-[140px]"
            title={targetAgentName}
          >
            {targetAgentName}
          </span>
        )}
        {opp.confidence && (
          <span
            className="text-[9px] uppercase font-medium tracking-wider shrink-0"
            style={{
              color:
                CONFIDENCE_COLOR[opp.confidence] ?? CONFIDENCE_COLOR.medium,
            }}
            title="Confidence"
          >
            {opp.confidence}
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
        <div className="px-2.5 pb-2.5 pt-1 space-y-2.5 border-t border-[var(--aw-bg-2)]">
          {opp.currentInstruction && (
            <Field label="Current instruction">{opp.currentInstruction}</Field>
          )}
          {opp.observation && (
            <Field label="Observation">{opp.observation}</Field>
          )}
          {opp.evidence && opp.evidence.length > 0 && (
            <Field label={`Evidence (${opp.evidence.length})`}>
              <ul className="space-y-1">
                {opp.evidence.map((e, i) => (
                  <li
                    key={i}
                    className="pl-2 border-l-2 border-[var(--aw-bg-3)] italic"
                  >
                    {e}
                  </li>
                ))}
              </ul>
            </Field>
          )}
          {opp.suggestedEnhancement && (
            <CalloutField label="Suggested enhancement">
              {opp.suggestedEnhancement}
            </CalloutField>
          )}
          {opp.expectedBenefit && (
            <Field label="Expected benefit">{opp.expectedBenefit}</Field>
          )}

          {opp.agentId && opp.feedbackText && (
            <div className="rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)] p-2.5">
              {targetAgentName && (
                <p className="text-[9px] text-[var(--aw-text-4)] mb-1">
                  Feedback for{' '}
                  <span className="text-[var(--aw-text-2)] font-medium">
                    {targetAgentName}
                  </span>
                </p>
              )}
              <div className="flex items-end gap-2">
                <p className="text-[10px] text-[var(--aw-text-2)] flex-1 leading-relaxed">
                  {opp.feedbackText}
                </p>
                <button
                  onClick={handleAddFeedback}
                  disabled={feedbackState !== 'idle'}
                  className={cn(
                    'flex items-center gap-1 text-[10px] px-2 py-1 rounded shrink-0 font-medium transition-colors',
                    feedbackState === 'added'
                      ? 'bg-[var(--aw-green)]/15 text-[var(--aw-green)]'
                      : 'bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white disabled:opacity-40 disabled:cursor-not-allowed',
                  )}
                  title={`Add as feedback (${humanizeLabel(validCategory)})`}
                >
                  {feedbackState === 'added' ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <MessageSquarePlus className="h-3 w-3" />
                  )}
                  {feedbackState === 'added'
                    ? 'Added'
                    : feedbackState === 'adding'
                      ? 'Adding…'
                      : 'Add as Feedback'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
