'use client';

import Link from 'next/link';
import {
  Layers,
  Wand2,
  Zap,
  MessageSquare,
  Clock,
  ArrowLeft,
  FolderOpen,
} from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useActiveSourceId } from '@/hooks/use-active-source-id';
import { formatDuration } from '@/lib/utils';
import { useSkill } from '../api/get-skill';
import { useSkillAnalysisCycles } from '../api/get-skill-analysis-cycles';
import { AnalysisHistory } from './analysis-history';
import { ContextDocuments } from './context-documents';
import { ExecutionHistory } from './execution-history';
import { FeedbackAnalytics } from './feedback-analytics';
import { ProjectContextDocuments } from './project-context-documents';
import { SelfHealingConfig } from './self-healing-config';
import { StatCard } from './stat-card';

type SkillDetailProps = {
  skillId: string;
  /** The session search, composed in by the route. */
  search: React.ReactNode;
};

export function SkillDetail({ skillId, search }: SkillDetailProps) {
  // Skills are per-source; this follows the source picked on the Skills page.
  const sourceId = useActiveSourceId();
  const skillQuery = useSkill({ skillId, sourceId });
  const selectedSkill = skillQuery.data;
  const analysisCycles =
    useSkillAnalysisCycles({ skillId, sourceId }).data ?? [];

  if (skillQuery.error) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3">
        <p role="alert" className="text-sm text-[var(--aw-red-bright)]">
          {skillQuery.error.message}
        </p>
        <Link
          href="/skills"
          className="text-xs text-[var(--aw-blue)] hover:underline"
        >
          Back to Skills
        </Link>
      </div>
    );
  }

  if (!selectedSkill) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-[var(--aw-blue)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const skill = selectedSkill.skill;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border sticky top-0 z-10 bg-background/95 backdrop-blur">
        <div className="px-6 py-3 grid grid-cols-3 items-center gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-1.5 hover:opacity-80 transition-opacity shrink-0"
            >
              <Layers className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm">AgentWatch</span>
            </Link>
            <span className="text-border shrink-0">/</span>
            <Link
              href="/skills"
              className="flex items-center gap-1 hover:opacity-80 transition-opacity shrink-0"
            >
              <Wand2 className="h-4 w-4 text-primary" />
              <span className="text-sm text-muted-foreground hover:text-foreground">
                Skills
              </span>
            </Link>
            <span className="text-border shrink-0">/</span>
            <span className="text-sm font-medium font-mono truncate">
              {skill.name}
            </span>
          </div>
          <div className="flex justify-center">
            <div className="w-full max-w-sm">{search}</div>
          </div>
          <div className="flex items-center justify-end">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <Link
          href="/skills"
          className="inline-flex items-center gap-1 text-xs text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] mb-4"
        >
          <ArrowLeft className="h-3 w-3" />
          Back to Skills
        </Link>

        {/* Skill header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-xl font-semibold text-[var(--aw-text-0)] font-mono">
              /{skill.name}
            </h1>
          </div>
          <div className="text-sm text-[var(--aw-text-2)] font-mono">
            {skill.project}
          </div>
          {skill.description && (
            <p className="text-sm text-[var(--aw-text-1)] mt-2">
              {skill.description}
            </p>
          )}
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-8">
          <StatCard
            icon={<Zap className="h-4 w-4" />}
            label="Executions"
            value={String(skill.totalExecutions)}
          />
          <StatCard
            icon={<FolderOpen className="h-4 w-4" />}
            label="Sessions"
            value={String(skill.totalSessions)}
          />
          <StatCard
            icon={<MessageSquare className="h-4 w-4" />}
            label="Feedback"
            value={String(skill.totalFeedback)}
          />
          <StatCard
            icon={<Clock className="h-4 w-4" />}
            label="Avg Duration"
            value={
              skill.avgDurationMs > 0
                ? formatDuration(skill.avgDurationMs)
                : '—'
            }
          />
          <StatCard
            icon={<Wand2 className="h-4 w-4" />}
            label="Analysis Cycles"
            value={String(analysisCycles.length)}
          />
        </div>

        {/* Tabs */}
        <Tabs defaultValue="overview">
          <TabsList className="bg-[var(--aw-bg-1)] border border-[var(--aw-bg-3)]">
            <TabsTrigger value="overview" className="text-xs">
              Overview
            </TabsTrigger>
            <TabsTrigger value="executions" className="text-xs">
              Executions
            </TabsTrigger>
            <TabsTrigger value="feedback" className="text-xs">
              Feedback
            </TabsTrigger>
            <TabsTrigger value="analysis" className="text-xs">
              Analysis
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4">
              <div className="space-y-4">
                <SelfHealingConfig
                  skillId={skillId}
                  sourceId={sourceId}
                  enabled={skill.selfHealingEnabled}
                  mode={skill.selfHealingMode}
                  threshold={skill.selfHealingThreshold}
                />
                <ProjectContextDocuments
                  project={skill.project}
                  sourceId={sourceId}
                />
                <ContextDocuments
                  skillId={skillId}
                  sourceId={sourceId}
                  files={selectedSkill.contextFiles}
                />
              </div>
              <div className="space-y-4">
                <div className="rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] p-4">
                  <h3 className="text-xs font-medium text-[var(--aw-text-2)] mb-3 uppercase tracking-wide">
                    Skill Metadata
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[var(--aw-text-2)]">Name</dt>
                      <dd className="text-[var(--aw-text-0)] font-mono">
                        {skill.name}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[var(--aw-text-2)]">Project</dt>
                      <dd className="text-[var(--aw-text-0)] font-mono">
                        {skill.project}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[var(--aw-text-2)]">Created</dt>
                      <dd className="text-[var(--aw-text-0)]">
                        {new Date(skill.createdAt).toLocaleDateString()}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[var(--aw-text-2)]">
                        Last Execution
                      </dt>
                      <dd className="text-[var(--aw-text-0)]">
                        {skill.lastExecutionAt
                          ? new Date(skill.lastExecutionAt).toLocaleDateString()
                          : 'Never'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[var(--aw-text-2)]">Last Analysis</dt>
                      <dd className="text-[var(--aw-text-0)]">
                        {skill.lastAnalysisAt
                          ? new Date(skill.lastAnalysisAt).toLocaleDateString()
                          : 'Never'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Quick feedback summary */}
                {selectedSkill.feedbackByCategory.length > 0 && (
                  <div className="rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] p-4">
                    <h3 className="text-xs font-medium text-[var(--aw-text-2)] mb-3 uppercase tracking-wide">
                      Top Feedback Categories
                    </h3>
                    <div className="space-y-1.5">
                      {selectedSkill.feedbackByCategory
                        .slice(0, 5)
                        .map((fb) => (
                          <div
                            key={fb.category}
                            className="flex items-center gap-2"
                          >
                            <div
                              className="h-2 w-2 rounded-sm shrink-0"
                              style={{ backgroundColor: fb.color }}
                            />
                            <span className="text-xs text-[var(--aw-text-1)] flex-1">
                              {fb.label}
                            </span>
                            <span className="text-xs text-[var(--aw-text-0)] font-mono">
                              {fb.count}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="executions">
            <div className="mt-4">
              <ExecutionHistory skillId={skillId} sourceId={sourceId} />
            </div>
          </TabsContent>

          <TabsContent value="feedback">
            <div className="mt-4">
              <FeedbackAnalytics
                feedbackItems={selectedSkill.feedbackItems}
                feedbackByCategory={selectedSkill.feedbackByCategory}
                feedbackByAgent={selectedSkill.feedbackByAgent}
                totalFeedback={skill.totalFeedback}
                analysisCycles={analysisCycles}
                improvementCycles={selectedSkill.improvementCycles ?? []}
              />
            </div>
          </TabsContent>

          <TabsContent value="analysis">
            <div className="mt-4">
              <AnalysisHistory skillId={skillId} sourceId={sourceId} />
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
