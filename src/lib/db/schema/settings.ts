import {
  bigint,
  boolean,
  doublePrecision,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { epochMs, ownerId } from './columns';

// Data that is not tied to one data source: each user's preferences and
// threshold alerts.

/** Each user's settings, such as alert thresholds and the Teams webhook. */
export const userPreferences = pgTable(
  'user_preferences',
  {
    userId: text()
      .notNull()
      .references(() => user.id),
    key: text().notNull(),
    value: jsonb().notNull(),
    updatedAt: epochMs().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/**
 * Preferences saved before sign-in existed (ADR-0009). A primary key column
 * cannot be NULL, so they wait here instead of in user_preferences until the
 * first sign-in on a machine claims them; nothing else writes here.
 */
export const unclaimedPreferences = pgTable('unclaimed_preferences', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: epochMs().notNull(),
});

/** Active sessions whose cost or duration crossed a threshold. */
export const thresholdAlerts = pgTable(
  'threshold_alerts',
  {
    id: text().primaryKey(),
    /** The local user the threshold monitor filed it for (ADR-0008). */
    userId: ownerId(),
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
    index('idx_threshold_alerts_user').on(t.userId),
  ],
);
