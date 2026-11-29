'use client';

import { useState } from 'react';
import { ChevronRight, Check, MessageSquarePlus, Target } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFeedbackStore } from '@/store/feedback-store';
import { useSessionStore } from '@/store/session-store';
import {
  Field,
  CalloutField,
  SEVERITY_COLOR,
} from '@/components/shared/cycle-section';
import { resolveAgentById } from '@/lib/agent-display';
import { FEEDBACK_CATEGORIES, type FeedbackCategory } from '@/types/feedback';
import type { ExecutionFinding } from '@/types/analytics';
import { humanizeLabel, CONFIDENCE_COLOR } from '../utils/analysis-labels';

export function ExecutionFindingCard({
  rec,
  sessionId,
}: {
  rec: ExecutionFinding;
  sessionId: string;
}) {
  const addFeedback = useFeedbackStore((s) => s.addFeedback);
  const { agentMap } = useSessionStore();
  const [expanded, setExpanded] = useState(false);
  const [feedbackState, setFeedbackState] = useState<
    'idle' | 'adding' | 'added'
  >('idle');

  const validCategory = FEEDBACK_CATEGORIES.some(
    (c) => c.value === rec.feedbackCategory,
  )
    ? (rec.feedbackCategory as FeedbackCategory)
    : 'other';

  // Resolved from the session's own agent data rather than trusting the
  // model to echo a name back — the id is all it needs to get right.
  const targetAgent = resolveAgentById(agentMap, rec.agentId);
  const targetAgentName = targetAgent
    ? targetAgent.description?.slice(0, 60) ||
      targetAgent.subagentType ||
      targetAgent.type
    : null;

  const handleAddFeedback = async () => {
    if (!rec.agentId || !rec.feedbackText || feedbackState !== 'idle') return;
    setFeedbackState('adding');
    const created = await addFeedback({
      sessionId,
      agentId: targetAgent?.id ?? rec.agentId,
      agentName: targetAgentName,
      category: validCategory,
      text: rec.feedbackText,
    });
    setFeedbackState(created ? 'added' : 'idle');
  };

  // The model's JSON is free-form text, not a validated schema — a
  // recommendation can arrive with any field missing, or with the model
  // having drifted to a different field name for the same concept
  // (`target`/`finding` instead of `title`/`observation` have both been
  // observed for otherwise-identical prompts). Fall back across both
  // rather than rendering a mostly-blank card.
  const severity = rec.severity || 'medium';
  const severityColor = SEVERITY_COLOR[severity] ?? SEVERITY_COLOR.medium;
  const heading = rec.title || rec.target || 'Recommendation';
  const body = rec.observation || rec.finding;
  // Only show target as its own field when it isn't already standing in for
  // the heading above.
  const showTarget = Boolean(rec.target && rec.title);

  return (
    <div
      className="rounded-r border-l-2 overflow-hidden"
      style={{
        borderLeftColor: severityColor,
        background: `${severityColor}0a`,
      }}
    >
      <button
        className="w-full flex items-center gap-2 p-2.5 hover:bg-[var(--aw-bg-1)]/50 transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        <span
          className="text-[9px] uppercase font-semibold tracking-wider shrink-0 w-12"
          style={{ color: severityColor }}
        >
          {severity}
        </span>
        <span
          className="text-[11px] font-medium text-[var(--aw-text-0)] flex-1 min-w-0"
          title={heading}
        >
          {heading}
        </span>
        {rec.category && (
          <span className="text-[9px] px-1 py-0.5 rounded bg-[var(--aw-bg-2)] text-[var(--aw-text-3)] shrink-0">
            {humanizeLabel(rec.category)}
          </span>
        )}
        {rec.confidence && (
          <span
            className="text-[9px] uppercase font-medium tracking-wider shrink-0"
            style={{
              color:
                CONFIDENCE_COLOR[rec.confidence] ?? CONFIDENCE_COLOR.medium,
            }}
            title="Confidence"
          >
            {rec.confidence}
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
          {body && <Field label="Observation">{body}</Field>}
          {rec.rootCause && <Field label="Root cause">{rec.rootCause}</Field>}
          {showTarget && (
            <Field label="Target">
              <span className="font-mono text-[10px] text-[var(--aw-text-2)] bg-[var(--aw-bg-4)] px-1.5 py-0.5 rounded break-all">
                {rec.target}
              </span>
            </Field>
          )}
          {rec.evidence && (
            <Field
              label={
                Array.isArray(rec.evidence)
                  ? `Evidence (${rec.evidence.length})`
                  : 'Evidence'
              }
            >
              {Array.isArray(rec.evidence) ? (
                <ul className="space-y-1">
                  {rec.evidence.map((e, i) => (
                    <li
                      key={i}
                      className="pl-2 border-l-2 border-[var(--aw-bg-3)] italic"
                    >
                      {e}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="italic">{rec.evidence}</span>
              )}
            </Field>
          )}
          {rec.recommendation && (
            <CalloutField label="Recommendation">
              {rec.recommendation}
            </CalloutField>
          )}

          {rec.agentId && rec.feedbackText && (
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
                  {rec.feedbackText}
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
