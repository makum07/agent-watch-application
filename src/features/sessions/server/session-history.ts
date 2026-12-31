import { and, desc, eq, ilike, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import {
  conversations,
  messageSearch,
  sessionHistory,
} from '@/lib/db/schema/sessions';
import { sourceIdFor } from '@/lib/db/source-id';
import { stripNul, toEpochMs } from '@/lib/db/write-helpers';
import type {
  SessionHistory,
  SessionHistoryUpdate,
  SessionSearchResult,
} from '@/types/history';
import type { Session } from '@/types/session';
import {
  extractAiTitle,
  extractFirstUserMessage,
} from '@/lib/parser/agent-correlator';
import {
  discoverSessions,
  backfillContentIndex,
} from '@/lib/services/session-ingester';

// Every column but the search vector, which only search queries need.
const historyColumns = {
  sessionId: sessionHistory.sessionId,
  title: sessionHistory.title,
  summary: sessionHistory.summary,
  project: sessionHistory.project,
  sessionCreated: sessionHistory.sessionCreated,
  firstOpened: sessionHistory.firstOpened,
  lastOpened: sessionHistory.lastOpened,
  openCount: sessionHistory.openCount,
  agentCount: sessionHistory.agentCount,
  artifactCount: sessionHistory.artifactCount,
  totalTokens: sessionHistory.totalTokens,
  totalToolCalls: sessionHistory.totalToolCalls,
  durationMs: sessionHistory.durationMs,
  primaryModel: sessionHistory.primaryModel,
  estimatedCost: sessionHistory.estimatedCost,
  isPinned: sessionHistory.isPinned,
  isFavorite: sessionHistory.isFavorite,
  tags: sessionHistory.tags,
  notes: sessionHistory.notes,
  sourceExists: sessionHistory.sourceExists,
  lastIndexed: sessionHistory.lastIndexed,
};

type HistoryRow = {
  [K in keyof typeof historyColumns]: (typeof sessionHistory.$inferSelect)[K];
};

function rowToHistory(row: HistoryRow): SessionHistory {
  return {
    sessionId: row.sessionId,
    title: row.title,
    summary: row.summary,
    project: row.project,
    sessionCreated: row.sessionCreated
      ? new Date(row.sessionCreated).toISOString()
      : new Date().toISOString(),
    firstOpened: new Date(row.firstOpened).toISOString(),
    lastOpened: new Date(row.lastOpened).toISOString(),
    openCount: row.openCount ?? 0,
    agentCount: row.agentCount ?? 0,
    artifactCount: row.artifactCount ?? 0,
    totalTokens: row.totalTokens ?? 0,
    totalToolCalls: row.totalToolCalls ?? 0,
    durationMs: row.durationMs ?? 0,
    primaryModel: row.primaryModel ?? '',
    estimatedCost: row.estimatedCost ?? 0,
    isPinned: Boolean(row.isPinned),
    isFavorite: Boolean(row.isFavorite),
    tags: (row.tags as string[] | null) ?? [],
    notes: row.notes,
    sourceExists: Boolean(row.sourceExists),
    lastIndexed: row.lastIndexed
      ? new Date(row.lastIndexed).toISOString()
      : new Date().toISOString(),
  };
}

/**
 * Records that `userId` opened the session: creates its history row, or
 * counts another open. Returns null when another user owns the row
 * (ADR-0009); the caller has normally checked the session is theirs already.
 */
export async function recordSessionOpen(
  userId: string,
  session: Session,
  sourceId?: string,
): Promise<SessionHistory | null> {
  const db = getDb();
  const now = Date.now();
  const title = stripNul(generateTitle(session, sourceId));
  const stats = {
    lastOpened: now,
    agentCount: session.totalAgents,
    artifactCount: 0,
    totalTokens: session.totalTokens,
    totalToolCalls: session.totalToolCalls,
    durationMs: session.duration.wallClock,
    primaryModel: session.primaryModel,
    estimatedCost: session.estimatedCost.total,
    sourceExists: true,
    lastIndexed: now,
  };

  // Insert first, so two first opens at once cannot both insert; the one
  // that finds a row counts as a later open.
  const [created] = await db
    .insert(sessionHistory)
    .values({
      sessionId: session.id,
      userId,
      sourceId: sourceIdFor(sourceId),
      title,
      summary: null,
      project: session.project,
      sessionCreated: toEpochMs(session.created),
      firstOpened: now,
      openCount: 1,
      isPinned: false,
      isFavorite: false,
      tags: [],
      notes: null,
      ...stats,
    })
    .onConflictDoNothing()
    .returning(historyColumns);
  if (created) return rowToHistory(created);

  const mine = ownHistory(userId, session.id);
  const [existing] = await db
    .select({ title: sessionHistory.title })
    .from(sessionHistory)
    .where(mine);
  if (!existing) return null;
  const [updated] = await db
    .update(sessionHistory)
    .set({
      ...stats,
      title: !isMeaninglessTitle(existing.title) ? existing.title : title,
      openCount: sql`${sessionHistory.openCount} + 1`,
    })
    .where(mine)
    .returning(historyColumns);
  return updated ? rowToHistory(updated) : null;
}

/** The condition "this history row is `userId`'s". */
function ownHistory(userId: string, sessionId: string) {
  return and(
    eq(sessionHistory.sessionId, sessionId),
    eq(sessionHistory.userId, userId),
  );
}

export async function getSessionHistory(
  userId: string,
  sessionId: string,
): Promise<SessionHistory | null> {
  const [row] = await getDb()
    .select(historyColumns)
    .from(sessionHistory)
    .where(ownHistory(userId, sessionId));
  return row ? rowToHistory(row) : null;
}

/** The user's opened sessions in one data source, pinned ones first. */
export async function listSessionHistory(
  userId: string,
  opts: {
    limit?: number;
    offset?: number;
    sort?: 'lastOpened' | 'created' | 'title';
    pinned?: boolean;
    favorite?: boolean;
    project?: string;
  },
  sourceId?: string,
): Promise<SessionHistory[]> {
  const {
    limit = 50,
    offset = 0,
    sort = 'lastOpened',
    pinned,
    favorite,
    project,
  } = opts;

  const conditions: SQL[] = [
    eq(sessionHistory.userId, userId),
    eq(sessionHistory.sourceId, sourceIdFor(sourceId)),
  ];
  if (pinned !== undefined) {
    conditions.push(eq(sessionHistory.isPinned, pinned));
  }
  if (favorite !== undefined) {
    conditions.push(eq(sessionHistory.isFavorite, favorite));
  }
  if (project) {
    // The project filter ignores case.
    conditions.push(ilike(sessionHistory.project, `%${project}%`));
  }

  // NULLS LAST lists sessions with no creation time after every dated one.
  const orderMap = {
    lastOpened: desc(sessionHistory.lastOpened),
    created: sql`${sessionHistory.sessionCreated} desc nulls last`,
    title: sessionHistory.title,
  };

  const rows = await getDb()
    .select(historyColumns)
    .from(sessionHistory)
    .where(and(...conditions))
    .orderBy(
      sql`${sessionHistory.isPinned} desc nulls last`,
      orderMap[sort] ?? orderMap.lastOpened,
    )
    .limit(limit)
    .offset(offset);
  return rows.map(rowToHistory);
}

/**
 * Builds a full-text query from free text: every word must match, and the
 * last one may be the start of a word, so results appear while typing. Each
 * word is quoted as one lexeme, which Postgres then splits the way it splits
 * the indexed text (`foo-bar` becomes the phrase `foo <-> bar`), so no input
 * can produce an invalid query; words with nothing searchable in them are
 * dropped. Returns null when there are no words at all.
 */
export function buildPrefixQuery(query: string): string | null {
  const words = query.trim().split(/\s+/).filter(Boolean).slice(0, 12);
  if (words.length === 0) return null;
  return words
    .map((word, i) => {
      const quoted = `'${word.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
      return i === words.length - 1 ? `${quoted}:*` : quoted;
    })
    .join(' & ');
}

// One fragment of up to 14 words around the match, without highlight
// markers, like the FTS5 snippet() call this replaces.
const SNIPPET_OPTIONS =
  'MaxFragments=1, MaxWords=14, MinWords=1, ShortWord=0, StartSel="", StopSel=""';

/** Wraps a fragment of `text` in … on each side where the text continues. */
function withEllipses(text: string, fragment: string): string {
  const at = text.indexOf(fragment);
  const before = at === 0 ? '' : '…';
  const after = at !== -1 && at + fragment.length >= text.length ? '' : '…';
  return `${before}${fragment}${after}`;
}

function titleForUnopenedSession(conv: {
  filePath: string;
  project: string;
}): string {
  try {
    const aiTitle = extractAiTitle(conv.filePath);
    if (aiTitle) return aiTitle;
    const firstMsg = extractFirstUserMessage(conv.filePath);
    if (firstMsg) return firstMsg;
  } catch {
    /* fall through to project name */
  }
  return conv.project || 'Session';
}

/**
 * Single search covering both session titles AND the actual prompt/response text of
 * every message in every session — so a remembered phrase from mid-conversation finds
 * the session even when it never made it into the title. Title matches rank first.
 */
export async function searchSessions(
  userId: string,
  query: string,
  limit = 10,
  sourceId?: string,
): Promise<SessionSearchResult[]> {
  const tsQuery = buildPrefixQuery(query);
  if (!tsQuery) return [];

  // Best-effort: catch up indexing a few never-opened sessions so they become
  // searchable too. Bounded so a single search never pays for a full history scan.
  try {
    await backfillContentIndex(userId, sourceId, 8);
  } catch {
    /* non-fatal */
  }

  const db = getDb();
  const source = sourceIdFor(sourceId);
  const matches = sql`to_tsquery('simple', ${tsQuery})`;
  const results = new Map<string, SessionSearchResult>();

  const titleRows = await db
    .select({
      sessionId: sessionHistory.sessionId,
      title: sessionHistory.title,
      project: sessionHistory.project,
      lastOpened: sessionHistory.lastOpened,
    })
    .from(sessionHistory)
    .where(
      and(
        eq(sessionHistory.userId, userId),
        eq(sessionHistory.sourceId, source),
        sql`${sessionHistory.searchVector} @@ ${matches}`,
      ),
    )
    .orderBy(
      sql`ts_rank(${sessionHistory.searchVector}, ${matches}) desc`,
      desc(sessionHistory.lastOpened),
    )
    .limit(limit);
  for (const row of titleRows) {
    results.set(row.sessionId, {
      sessionId: row.sessionId,
      title: row.title,
      project: row.project,
      lastOpened: new Date(row.lastOpened).toISOString(),
      snippet: null,
      matchType: 'title',
    });
  }

  if (results.size < limit) {
    const contentRows = await db
      .select({
        sessionId: messageSearch.sessionId,
        text: messageSearch.text,
        fragment: sql<string>`ts_headline('simple', ${messageSearch.text}, ${matches}, ${SNIPPET_OPTIONS})`,
        filePath: conversations.filePath,
        project: conversations.project,
        lastModified: conversations.lastModified,
        historyTitle: sessionHistory.title,
        historyProject: sessionHistory.project,
        historyLastOpened: sessionHistory.lastOpened,
      })
      .from(messageSearch)
      .innerJoin(conversations, eq(conversations.id, messageSearch.sessionId))
      .leftJoin(
        sessionHistory,
        and(
          eq(sessionHistory.sessionId, messageSearch.sessionId),
          eq(sessionHistory.userId, userId),
        ),
      )
      .where(
        and(
          eq(conversations.userId, userId),
          eq(conversations.sourceId, source),
          sql`${messageSearch.searchVector} @@ ${matches}`,
        ),
      )
      .orderBy(sql`ts_rank(${messageSearch.searchVector}, ${matches}) desc`)
      .limit(limit * 4);

    for (const row of contentRows) {
      if (results.has(row.sessionId) || results.size >= limit) continue;
      results.set(row.sessionId, {
        sessionId: row.sessionId,
        title: row.historyTitle ?? titleForUnopenedSession(row),
        project: row.historyProject ?? row.project,
        lastOpened: new Date(
          row.historyLastOpened ?? row.lastModified ?? Date.now(),
        ).toISOString(),
        snippet: withEllipses(row.text, row.fragment),
        matchType: 'content',
      });
    }
  }

  return Array.from(results.values()).slice(0, limit);
}

export async function updateSessionHistory(
  userId: string,
  sessionId: string,
  update: SessionHistoryUpdate,
): Promise<SessionHistory | null> {
  const changes: Partial<typeof sessionHistory.$inferInsert> = {};
  if (update.title !== undefined) changes.title = update.title;
  if (update.summary !== undefined) changes.summary = update.summary;
  if (update.isPinned !== undefined) changes.isPinned = update.isPinned;
  if (update.isFavorite !== undefined) changes.isFavorite = update.isFavorite;
  if (update.tags !== undefined) changes.tags = update.tags;
  if (update.notes !== undefined) changes.notes = update.notes;

  if (Object.keys(changes).length === 0)
    return getSessionHistory(userId, sessionId);

  const [row] = await getDb()
    .update(sessionHistory)
    .set(stripNul(changes))
    .where(ownHistory(userId, sessionId))
    .returning(historyColumns);
  return row ? rowToHistory(row) : null;
}

function generateTitle(session: Session, sourceId?: string): string {
  try {
    const discovered = discoverSessions(sourceId);
    const found = discovered.find((s) => s.id === session.id);
    if (found) {
      const aiTitle = extractAiTitle(found.filePath);
      if (aiTitle) return aiTitle;
      const firstMsg = extractFirstUserMessage(found.filePath);
      if (firstMsg) return firstMsg;
    }
  } catch {}
  const projectName =
    session.project.split(/[/\\]/).filter(Boolean).pop() || 'Project';
  const agentStr =
    session.totalAgents > 0
      ? ` — ${session.totalAgents} agent${session.totalAgents !== 1 ? 's' : ''}`
      : '';
  return `${projectName}${agentStr}`;
}

function isMeaninglessTitle(title: string): boolean {
  if (!title) return true;
  if (/^[0-9a-f]{8}/i.test(title)) return true;
  if (/ — \d+ agents?$/.test(title)) return true;
  if (/<[a-z-]+>/.test(title)) return true; // leaked command/caveat XML wrapper
  return false;
}
