import { index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import { epochMs, ownerId } from './columns';
import { conversations } from './sessions';

// Execution analysis cycles: Claude Code judging every agent of a session
// against its skill and agent instructions. Only AgentWatch holds this data.

export const executionAnalysisCycles = pgTable(
  'execution_analysis_cycles',
  {
    id: text().primaryKey(),
    userId: ownerId(),
    sessionId: text()
      .notNull()
      .references(() => conversations.id),
    cycleNumber: integer().notNull(),
    analysisPrompt: text().notNull(),
    analysisResponse: text(),
    executionFindings: jsonb(),
    outcomeFindings: jsonb(),
    enhancementOpportunities: jsonb(),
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
    index('idx_exec_analysis_session').on(t.sessionId, t.createdAt.desc()),
    index('idx_exec_analysis_user').on(t.userId),
  ],
);
