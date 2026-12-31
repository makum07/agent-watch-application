import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';
import { DEFAULT_SOURCE_ID, epochMs, ownerId, tsvector } from './columns';

// The index built from a data source's JSONL records (ADR-0001): sessions,
// their agents, artifacts and timeline, plus the searchable message text.
// Everything here except session_history's pins, favourites and the saved
// workspace layouts can be rebuilt by re-reading the records.

export const conversations = pgTable(
  'conversations',
  {
    id: text().primaryKey(),
    /**
     * The user who indexed the session. A session id is unique across the
     * database, so a session another user already indexed is not found for
     * anyone else (ADR-0009).
     */
    userId: ownerId(),
    sourceId: text().notNull().default(DEFAULT_SOURCE_ID),
    project: text().notNull(),
    created: epochMs(),
    lastModified: epochMs(),
    filePath: text().notNull(),
    status: text().default('unknown'),
  },
  (t) => [
    index('idx_conversations_source').on(t.sourceId),
    index('idx_conversations_user').on(t.userId),
  ],
);

export const agents = pgTable(
  'agents',
  {
    id: text().primaryKey(),
    sessionId: text()
      .notNull()
      .references(() => conversations.id),
    conversationId: text().notNull(),
    parentId: text(),
    parentConversationId: text(),
    toolUseId: text(),
    type: text().notNull(),
    subagentType: text(),
    model: text(),
    status: text().default('unknown'),
    startTime: epochMs(),
    endTime: epochMs(),
    durationMs: bigint({ mode: 'number' }).default(0),
    prompt: text(),
    description: text(),
    response: text(),
    schemaJson: jsonb(),
    isolation: text(),
    messageCount: integer().default(0),
    tokensInput: bigint({ mode: 'number' }).default(0),
    tokensOutput: bigint({ mode: 'number' }).default(0),
    tokensCacheCreation: bigint({ mode: 'number' }).default(0),
    tokensCacheRead: bigint({ mode: 'number' }).default(0),
    tokensTotal: bigint({ mode: 'number' }).default(0),
    toolCallSummary: jsonb().default([]),
    children: jsonb().default([]),
    depth: integer().default(0),
    jsonlPath: text(),
    skillInvocations: jsonb().default([]),
    // NULL means "not computed yet" and makes the ingester re-index the
    // session once; green in the UI means a clean success, so these matter.
    errorToolCount: integer(),
    deniedToolCount: integer(),
  },
  (t) => [
    index('idx_agents_session').on(t.sessionId),
    index('idx_agents_parent').on(t.parentId),
    index('idx_agents_conversation').on(t.conversationId),
  ],
);

export const artifacts = pgTable(
  'artifacts',
  {
    id: text().primaryKey(),
    sessionId: text()
      .notNull()
      .references(() => conversations.id),
    agentId: text().notNull(),
    type: text().notNull(),
    filePath: text().notNull(),
    toolName: text().notNull(),
    timestamp: epochMs(),
    contentPreview: text(),
    contentSize: bigint({ mode: 'number' }).default(0),
    createdBy: text(),
    modifiedBy: jsonb().default([]),
    consumedBy: jsonb().default([]),
  },
  (t) => [
    index('idx_artifacts_session').on(t.sessionId),
    index('idx_artifacts_agent').on(t.agentId),
  ],
);

export const timelineEvents = pgTable(
  'timeline_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    sessionId: text()
      .notNull()
      .references(() => conversations.id),
    agentId: text().notNull(),
    eventType: text().notNull(),
    timestamp: epochMs().notNull(),
    details: jsonb().default({}),
  },
  (t) => [index('idx_timeline_session').on(t.sessionId, t.timestamp)],
);

/**
 * One row per session the user has seen: what the home page lists and
 * searches, through `search_vector`.
 */
export const sessionHistory = pgTable(
  'session_history',
  {
    sessionId: text().primaryKey(),
    userId: ownerId(),
    sourceId: text().notNull().default(DEFAULT_SOURCE_ID),
    title: text().notNull(),
    summary: text(),
    project: text().notNull(),
    sessionCreated: epochMs(),
    firstOpened: epochMs().notNull(),
    lastOpened: epochMs().notNull(),
    openCount: integer().default(1),
    agentCount: integer().default(0),
    artifactCount: integer().default(0),
    totalTokens: bigint({ mode: 'number' }).default(0),
    totalToolCalls: integer().default(0),
    durationMs: bigint({ mode: 'number' }).default(0),
    primaryModel: text().default(''),
    estimatedCost: doublePrecision().default(0),
    isPinned: boolean().default(false),
    isFavorite: boolean().default(false),
    tags: jsonb().default([]),
    notes: text(),
    sourceExists: boolean().default(true),
    lastIndexed: epochMs(),
    // 'simple' does no stemming, so a search matches the words as typed.
    searchVector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary, '') || ' ' || project || ' ' || coalesce(tags::text, ''))`,
    ),
  },
  (t) => [
    index('idx_history_source').on(t.sourceId),
    index('idx_history_user').on(t.userId),
    index('idx_history_last_opened').on(t.lastOpened.desc()),
    index('idx_history_pinned').on(t.isPinned, t.lastOpened.desc()),
    index('idx_history_project').on(t.project),
    index('idx_history_search').using('gin', t.searchVector),
  ],
);

/**
 * The user and assistant text of every message, so a session can be found
 * by a remembered phrase.
 */
export const messageSearch = pgTable(
  'message_search',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
    sessionId: text().notNull(),
    role: text().notNull(),
    ts: epochMs(),
    text: text().notNull(),
    // A tsvector must stay under 1 MB, so very long messages are indexed by
    // their first 100,000 characters only.
    searchVector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', left(text, 100000))`,
    ),
  },
  (t) => [
    index('idx_message_search_session').on(t.sessionId),
    index('idx_message_search_vector').using('gin', t.searchVector),
  ],
);

export const workspaceSnapshots = pgTable(
  'workspace_snapshots',
  {
    id: text().primaryKey(),
    sessionId: text()
      .notNull()
      .references(() => sessionHistory.sessionId, { onDelete: 'cascade' }),
    /**
     * The session's owner, copied onto each snapshot: snapshots are saved
     * with an id the browser chooses and read by session id, so a column of
     * their own lets every query filter in one condition (ADR-0009).
     */
    userId: ownerId(),
    savedAt: epochMs().notNull(),
    isAutoSave: boolean().default(true),
    name: text(),
    snapshotData: jsonb().notNull(),
    snapshotSize: bigint({ mode: 'number' }),
  },
  (t) => [
    index('idx_workspace_session').on(t.sessionId, t.savedAt.desc()),
    index('idx_workspace_user').on(t.userId),
  ],
);
