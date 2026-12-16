'use client';

import { Check, Activity, TrendingUp, Map as MapIcon } from 'lucide-react';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { InfoTooltip } from '@/components/shared/cycle-section';
import type { SkillAnalysisCycle } from '@/types/skills';
import { CopyButton, CalloutField } from './analysis-fields';
import { RecommendationCard } from './recommendation-card';
import {
  GrowthOpportunityCard,
  PhaseGrowthOpportunityCard,
} from './growth-opportunity-cards';

export function OverviewTab({
  cycle,
  hasSummary,
  onApprove,
  editingFixPrompt,
  fixPromptText,
  onStartEditFixPrompt,
  onCancelEditFixPrompt,
  onFixPromptChange,
}: {
  cycle: SkillAnalysisCycle;
  hasSummary: boolean;
  onApprove: () => void;
  editingFixPrompt: string | null;
  fixPromptText: string;
  onStartEditFixPrompt: (text: string) => void;
  onCancelEditFixPrompt: () => void;
  onFixPromptChange: (text: string) => void;
}) {
  if (!hasSummary) {
    return (
      <div className="text-center py-8 text-[var(--aw-text-4)]">
        <p className="text-xs">
          {cycle.status === 'analyzing' || cycle.status === 'applying'
            ? 'Results will appear here once the run finishes — check Activity for live progress.'
            : 'No findings recorded for this cycle.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 text-xs">
        <div>
          <span className="text-[var(--aw-text-2)]">Sessions analyzed:</span>{' '}
          <span className="text-[var(--aw-text-1)] font-medium">
            {cycle.sessionsAnalyzed.length}
          </span>
        </div>
        <div>
          <span className="text-[var(--aw-text-2)]">Feedback analyzed:</span>{' '}
          <span className="text-[var(--aw-text-1)] font-medium">
            {cycle.feedbackAnalyzed.length}
          </span>
        </div>
      </div>

      {cycle.currentStatus && (
        <CalloutField
          label="Current Status"
          tone="purple"
          icon={<Activity className="h-3 w-3" />}
          size="base"
          tooltip="A quick summary of how well this skill has been working overall, based on everything recorded about it so far — not just this one report."
        >
          <MarkdownRenderer content={cycle.currentStatus} size="base" />
        </CalloutField>
      )}

      {cycle.recommendations && cycle.recommendations.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wider">
              Recommendations ({cycle.recommendations.length})
            </span>
            <InfoTooltip text="Specific problems found in past runs of this skill, along with proof and how sure we are about each one." />
          </div>
          <div className="space-y-2">
            {cycle.recommendations.map((rec, i) => (
              <RecommendationCard key={i} rec={rec} />
            ))}
          </div>
        </div>
      )}

      {cycle.growthOpportunities && cycle.growthOpportunities.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <TrendingUp className="h-3 w-3 text-[var(--aw-green)]" />
            <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wider">
              Growth Opportunities ({cycle.growthOpportunities.length})
            </span>
            <InfoTooltip text="Not fixes for something broken — ideas for how this skill could do more, or do it better." />
          </div>
          <div className="space-y-2">
            {cycle.growthOpportunities.map((op, i) => (
              <GrowthOpportunityCard key={i} op={op} />
            ))}
          </div>
        </div>
      )}

      {cycle.phaseGrowthOpportunities &&
        cycle.phaseGrowthOpportunities.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <MapIcon className="h-3 w-3 text-[var(--aw-blue)]" />
              <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wider">
                Phase-Level Growth Opportunities (
                {cycle.phaseGrowthOpportunities.length})
              </span>
              <InfoTooltip text="Looks beyond this one skill, at the bigger stage of work it's part of, and suggests improvements there too." />
            </div>
            <div className="space-y-2">
              {cycle.phaseGrowthOpportunities.map((op, i) => (
                <PhaseGrowthOpportunityCard key={i} op={op} />
              ))}
            </div>
          </div>
        )}

      {cycle.fixPrompt && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wider">
              Fix Prompt
            </span>
            <CopyButton
              text={
                editingFixPrompt === cycle.id ? fixPromptText : cycle.fixPrompt
              }
            />
          </div>
          {editingFixPrompt === cycle.id ? (
            <textarea
              value={fixPromptText}
              onChange={(e) => onFixPromptChange(e.target.value)}
              className="w-full h-40 text-[11px] bg-[var(--aw-bg-4)] border border-[var(--aw-bg-3)] rounded p-2.5 text-[var(--aw-text-1)] font-mono resize-y focus:outline-none focus:border-[var(--aw-blue)]/50"
            />
          ) : (
            <pre className="bg-[var(--aw-bg-4)] rounded border border-[var(--aw-bg-2)] p-3 text-[10px] text-[var(--aw-text-1)] max-h-[200px] overflow-y-auto whitespace-pre-wrap font-mono leading-relaxed">
              {cycle.fixPrompt}
            </pre>
          )}

          {cycle.status === 'awaiting_review' && (
            <div className="flex items-center gap-2 mt-2.5">
              {editingFixPrompt === cycle.id ? (
                <>
                  <button
                    onClick={onApprove}
                    className="flex items-center gap-1 text-xs px-3 py-1.5 rounded bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white font-medium"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Apply Edited Prompt
                  </button>
                  <button
                    onClick={onCancelEditFixPrompt}
                    className="text-xs px-3 py-1.5 rounded bg-[var(--aw-bg-2)] hover:bg-[var(--aw-bg-3)] text-[var(--aw-text-1)]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={onApprove}
                    className="flex items-center gap-1 text-xs px-3 py-1.5 rounded bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white font-medium"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve & Apply
                  </button>
                  <button
                    onClick={() => onStartEditFixPrompt(cycle.fixPrompt!)}
                    className="text-xs px-3 py-1.5 rounded bg-[var(--aw-bg-2)] hover:bg-[var(--aw-bg-3)] text-[var(--aw-text-1)]"
                  >
                    Edit Fix Prompt
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {cycle.completedAt && (
        <div className="text-[10px] text-[var(--aw-text-4)] pt-2 border-t border-[var(--aw-bg-2)]">
          Completed{' '}
          {new Date(cycle.completedAt).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      )}
    </div>
  );
}
