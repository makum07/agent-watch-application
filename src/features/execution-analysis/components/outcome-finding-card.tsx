'use client';

import { useState } from 'react';
import { ChevronRight, Check, MessageSquarePlus, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFeedbackStore } from '@/store/feedback-store';
import { useSessionStore } from '@/store/session-store';
import { Field, CalloutField } from '@/components/shared/cycle-section';
import { resolveAgentById } from '@/lib/agent-display';
import { FEEDBACK_CATEGORIES, type FeedbackCategory } from '@/types/feedback';
import type { ExecutionOutcomeFinding } from '@/types/analytics';
import { humanizeLabel, CONFIDENCE_COLOR } from '../utils/analysis-labels';

export function OutcomeFindingCard({
  finding,
  sessionId,
}: {
  finding: ExecutionOutcomeFinding;
  sessionId: string;
}) {
  const addFeedback = useFeedbackStore((s) => s.addFeedback);
  const { agentMap } = useSessionStore();
  const [expanded, setExpanded] = useState(false);
  const [feedbackState, setFeedbackState] = useState<
    'idle' | 'adding' | 'added'
  >('idle');

  const validCategory = FEEDBACK_CATEGORIES.some(
    (c) => c.value === finding.feedbackCategory,
  )
    ? (finding.feedbackCategory as FeedbackCategory)
    : 'other';

  const targetAgent = resolveAgentById(agentMap, finding.agentId);
  const targetAgentName = targetAgent
    ? targetAgent.description?.slice(0, 60) ||
      targetAgent.subagentType ||
      targetAgent.type
    : null;

  const handleAddFeedback = async () => {
    if (!finding.agentId || !finding.feedbackText || feedbackState !== 'idle')
      return;
    setFeedbackState('adding');
    const created = await addFeedback({
      sessionId,
      agentId: targetAgent?.id ?? finding.agentId,
      agentName: targetAgentName,
      category: validCategory,
      text: finding.feedbackText,
    });
    setFeedbackState(created ? 'added' : 'idle');
  };

  const heading = finding.title || 'Outcome finding';

  return (
    <div
      className="rounded-r border-l-2 overflow-hidden"
      style={{
        borderLeftColor: 'var(--aw-orange-bright)',
        background: 'var(--aw-orange-bright)0a',
      }}
    >
      <button
        className="w-full flex items-center gap-2 p-2.5 hover:bg-[var(--aw-bg-1)]/50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        <Target
          className="h-3 w-3 shrink-0"
          style={{ color: 'var(--aw-orange-bright)' }}
        />
        <span
          className="text-[11px] font-medium text-[var(--aw-text-0)] flex-1 min-w-0"
          title={heading}
        >
          {heading}
        </span>
        {finding.confidence && (
          <span
            className="text-[9px] uppercase font-medium tracking-wider shrink-0"
            style={{
              color:
                CONFIDENCE_COLOR[finding.confidence] ?? CONFIDENCE_COLOR.medium,
            }}
            title="Confidence"
          >
            {finding.confidence}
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
          {finding.whatWasExpected && (
            <Field label="What the task needed">
              {finding.whatWasExpected}
            </Field>
          )}
          {finding.whatWasProduced && (
            <Field label="What was produced">{finding.whatWasProduced}</Field>
          )}
          {finding.gap && (
            <CalloutField label="Gap">{finding.gap}</CalloutField>
          )}
          {finding.evidence && finding.evidence.length > 0 && (
            <Field label={`Evidence (${finding.evidence.length})`}>
              <ul className="space-y-1">
                {finding.evidence.map((e, i) => (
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

          {finding.agentId && finding.feedbackText && (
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
                  {finding.feedbackText}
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
