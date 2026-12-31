import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';
import { epochMs, ownerId } from './columns';

// Feedback items and improvement cycles. Only AgentWatch holds this data:
// it cannot be rebuilt from the JSONL records.

export const feedbackItems = pgTable(
  'feedback_items',
  {
    id: text().primaryKey(),
    userId: ownerId(),
    sessionId: text().notNull(),
    agentId: text().notNull(),
    messageId: text(),
    artifactId: text(),
    category: text().notNull(),
    text: text().notNull(),
    agentName: text(),
    createdAt: epochMs().notNull(),
  },
  (t) => [
    index('idx_feedback_session').on(t.sessionId),
    index('idx_feedback_agent').on(t.sessionId, t.agentId),
    index('idx_feedback_user').on(t.userId),
  ],
);

export const improvementCycles = pgTable(
  'improvement_cycles',
  {
    id: text().primaryKey(),
    userId: ownerId(),
    sessionId: text().notNull(),
    cycleNumber: integer().notNull(),
    feedbackIds: jsonb().notNull().default([]),
    generatedPrompt: text().notNull(),
    claudeResponse: text(),
    status: text().default('pending'),
    createdAt: epochMs().notNull(),
    completedAt: epochMs(),
    jsonlSnapshotSize: bigint({ mode: 'number' }),
    fileChanges: jsonb(),
    streamEntries: jsonb(),
    /** 'approve' (each edit approved in the browser) or 'skip'. */
    permissionMode: text().default('approve'),
  },
  (t) => [
    index('idx_improvements_session').on(t.sessionId, t.createdAt.desc()),
    index('idx_improvements_user').on(t.userId),
  ],
);
