'use client';

import { Clock, LayoutDashboard, Layers } from 'lucide-react';

type ResumeChoiceDialogProps = {
  projectName: string;
  totalAgents: number;
  onResume: () => void;
  onOpenView: (view: 'timeline' | 'analytics') => void;
  onStartFresh: () => void;
};

/** Offered when the session has a saved layout: resume it, open another view, or start fresh. */
export function ResumeChoiceDialog({
  projectName,
  totalAgents,
  onResume,
  onOpenView,
  onStartFresh,
}: ResumeChoiceDialogProps) {
  return (
    <div className="absolute inset-0 z-50 bg-black/70 flex items-center justify-center">
      <div className="bg-card border border-border rounded-xl p-6 w-full max-w-sm shadow-xl">
        <h2 className="text-base font-semibold mb-1">Resume Session</h2>
        <p className="text-xs text-muted-foreground mb-4">
          {projectName} — {totalAgents} agent
          {totalAgents !== 1 ? 's' : ''}
        </p>
        <div className="space-y-2">
          <button
            onClick={onResume}
            className="w-full flex items-center gap-3 p-3 rounded-lg bg-primary/10 border border-primary/30 hover:bg-primary/20 text-left transition-colors"
          >
            <Layers className="h-4 w-4 text-primary shrink-0" />
            <div>
              <div className="text-sm font-medium">Resume Last Workspace</div>
              <div className="text-xs text-muted-foreground">
                Continue where you left off
              </div>
            </div>
          </button>
          <button
            onClick={() => onOpenView('timeline')}
            className="w-full flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent text-left transition-colors"
          >
            <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
            <div>
              <div className="text-sm font-medium">Timeline View</div>
              <div className="text-xs text-muted-foreground">
                Visualize agent execution
              </div>
            </div>
          </button>
          <button
            onClick={() => onOpenView('analytics')}
            className="w-full flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent text-left transition-colors"
          >
            <LayoutDashboard className="h-4 w-4 text-muted-foreground shrink-0" />
            <div>
              <div className="text-sm font-medium">Analytics</div>
              <div className="text-xs text-muted-foreground">
                Tokens, cost, and metrics
              </div>
            </div>
          </button>
          <button
            onClick={onStartFresh}
            className="w-full text-xs text-muted-foreground hover:text-foreground text-left px-3 py-2 transition-colors"
          >
            Start fresh
          </button>
        </div>
      </div>
    </div>
  );
}
