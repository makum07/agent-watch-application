import {
  bigint,
  boolean,
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';
import { epochMs } from './columns';

// App-wide data that is not tied to one data source.

/** Settings such as alert thresholds, the Teams webhook and custom sources. */
export const userPreferences = pgTable('user_preferences', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: epochMs().notNull(),
});

/** Active sessions whose cost or duration crossed a threshold. */
export const thresholdAlerts = pgTable(
  'threshold_alerts',
  {
    id: text().primaryKey(),
    sessionId: text().notNull(),
    /** The data source's label, shown in the alert. */
    source: text().notNull(),
    project: text().notNull(),
    title: text().notNull(),
    thresholdType: text().notNull(),
    thresholdValue: doublePrecision().notNull(),
    actualValue: doublePrecision().notNull(),
    status: text().notNull().default('active'),
    createdAt: epochMs().notNull(),
    updatedAt: epochMs().notNull(),
    resolvedAt: epochMs(),
    notifiedTeams: boolean().default(false),
    sessionCost: doublePrecision().notNull(),
    sessionTokens: bigint({ mode: 'number' }).notNull(),
    sessionDurationMs: bigint({ mode: 'number' }).notNull(),
  },
  (t) => [
    index('idx_threshold_alerts_session').on(t.sessionId),
    index('idx_threshold_alerts_status').on(t.status, t.createdAt.desc()),
  ],
);
