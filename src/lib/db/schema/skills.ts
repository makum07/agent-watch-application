import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
} from 'drizzle-orm/pg-core';
import { DEFAULT_SOURCE_ID, epochMs, ownerId } from './columns';
import { conversations } from './sessions';

// The skill registry, built from the skills sessions actually ran, plus
// skill analysis cycles and the context documents analysis reads.
//
// A skill row itself has no owner yet: it is shared by everyone whose
// sessions ran it, and each user sees only their own executions, cycles and
// documents of it (ADR-0009). Step 6 (D-11) gives skills a proper scope.

export const skills = pgTable(
  'skills',
  {
    id: text().primaryKey(),
    sourceId: text().notNull().default(DEFAULT_SOURCE_ID),
    project: text().notNull(),
    name: text().notNull(),
    description: text(),
    version: integer().default(1),
    selfHealingEnabled: boolean().default(false),
    selfHealingMode: text().default('analysis_only'),
    selfHealingThreshold: integer().default(5),
    executionsSinceLastCycle: integer().default(0),
    createdAt: epochMs().notNull(),
    updatedAt: epochMs().notNull(),
  },
  (t) => [
    unique('skills_source_project_name_unique').on(
      t.sourceId,
      t.project,
      t.name,
    ),
    index('idx_skills_project').on(t.project),
    index('idx_skills_name').on(t.name),
  ],
);

export const skillExecutions = pgTable(
  'skill_executions',
  {
    id: text().primaryKey(),
    skillId: text()
      .notNull()
      .references(() => skills.id),
    sessionId: text()
      .notNull()
      .references(() => conversations.id),
    agentId: text().notNull(),
    invocationId: text().notNull(),
    timestamp: epochMs().notNull(),
    durationMs: bigint({ mode: 'number' }),
    args: text(),
    feedbackCount: integer().default(0),
  },
  (t) => [
    index('idx_skill_exec_skill').on(t.skillId, t.timestamp.desc()),
    index('idx_skill_exec_session').on(t.sessionId),
    index('idx_skill_exec_invocation').on(t.invocationId),
  ],
);

export const skillAnalysisCycles = pgTable(
  'skill_analysis_cycles',
  {
    id: text().primaryKey(),
    userId: ownerId(),
    skillId: text()
      .notNull()
      .references(() => skills.id),
    cycleNumber: integer().notNull(),
    triggerType: text().notNull().default('manual'),
    sessionsAnalyzed: jsonb().default([]),
    feedbackAnalyzed: jsonb().default([]),
    analysisPrompt: text().notNull(),
    analysisResponse: text(),
    fixPrompt: text(),
    recommendations: jsonb(),
    currentStatus: text(),
    growthOpportunities: jsonb(),
    phaseGrowthOpportunities: jsonb(),
    status: text().default('pending'),
    streamEntries: jsonb(),
    /** The model the CLI reported running, not only the one requested. */
    model: text(),
    /** The new one-shot `claude` session the analysis ran in. */
    cliSessionId: text(),
    createdAt: epochMs().notNull(),
    completedAt: epochMs(),
  },
  (t) => [
    index('idx_skill_analysis_skill').on(t.skillId, t.createdAt.desc()),
    index('idx_skill_analysis_user').on(t.userId),
  ],
);

export const skillContextFiles = pgTable(
  'skill_context_files',
  {
    id: text().primaryKey(),
    userId: ownerId(),
    skillId: text()
      .notNull()
      .references(() => skills.id),
    filename: text().notNull(),
    mimeType: text().notNull(),
    fileSize: bigint({ mode: 'number' }).notNull(),
    rawPath: text().notNull(),
    textPath: text(),
    extractedText: text().notNull(),
    createdAt: epochMs().notNull(),
  },
  (t) => [
    index('idx_context_files_skill').on(t.skillId, t.createdAt.desc()),
    index('idx_context_files_user').on(t.userId),
  ],
);

/** Context documents shared by every skill in a project, uploaded once. */
export const projectContextFiles = pgTable(
  'project_context_files',
  {
    id: text().primaryKey(),
    userId: ownerId(),
    sourceId: text().notNull().default(DEFAULT_SOURCE_ID),
    project: text().notNull(),
    filename: text().notNull(),
    mimeType: text().notNull(),
    fileSize: bigint({ mode: 'number' }).notNull(),
    rawPath: text().notNull(),
    textPath: text(),
    extractedText: text().notNull(),
    createdAt: epochMs().notNull(),
  },
  (t) => [
    index('idx_project_context_files_project').on(
      t.sourceId,
      t.project,
      t.createdAt.desc(),
    ),
    index('idx_project_context_files_user').on(t.userId),
  ],
);
