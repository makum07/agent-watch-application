import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  max,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import {
  feedbackItems as feedbackItemsTable,
  improvementCycles as improvementCyclesTable,
} from '@/lib/db/schema/feedback';
import { agents, conversations } from '@/lib/db/schema/sessions';
import { sessionOwnedBy } from '@/lib/db/ownership';
import {
  skillAnalysisCycles,
  skillExecutions,
  skills,
} from '@/lib/db/schema/skills';
import { sourceIdFor } from '@/lib/db/source-id';
import { FEEDBACK_CATEGORIES } from '@/types/feedback';
import { listProjectContextFiles } from './project-context';
import type {
  Skill,
  SkillSummary,
  SkillExecution,
  SkillDetailData,
  SkillFeedbackAggregate,
  SkillFeedbackItem,
  SelfHealingMode,
  AnalysisStatus,
} from '@/types/skills';
import { autoRegisterFromSessions } from './skill-sync';
import { mapAnalysisCycleRow } from './skill-analysis-cycles';
import { listContextFiles } from './skill-documents';
import { isSkillVisible, skillVisibleTo } from './skill-visibility';

// Reads skills and their executions, feedback and settings for the skills
// pages. Every function takes the signed-in user's id: a user sees only the
// skills they can see (skill-visibility.ts), and of those only their own
// executions, feedback, cycles and documents (ADR-0009).

type SkillRow = typeof skills.$inferSelect;

function toIso(ts: number | null): string | null {
  return ts ? new Date(ts).toISOString() : null;
}

/** A number from a raw query: drivers return bigint and numeric as strings. */
function toNum(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function mapSkillRow(row: SkillRow): Skill {
  return {
    id: row.id,
    project: row.project,
    name: row.name,
    description: row.description ?? null,
    version: row.version ?? 1,
    selfHealingEnabled: !!row.selfHealingEnabled,
    selfHealingMode:
      (row.selfHealingMode as SelfHealingMode | null) ?? 'analysis_only',
    selfHealingThreshold: row.selfHealingThreshold ?? 5,
    executionsSinceLastCycle: row.executionsSinceLastCycle ?? 0,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function categoryMeta(category: string) {
  const meta = FEEDBACK_CATEGORIES.find((c) => c.value === category);
  return {
    label: meta?.label ?? category,
    color: meta?.color ?? '#8b949e',
  };
}

async function rawRows(query: SQL): Promise<Record<string, unknown>[]> {
  // node-postgres and PGlite both return { rows }.
  const result = (await getDb().execute(query)) as unknown as {
    rows: Record<string, unknown>[];
  };
  return result.rows;
}

/**
 * The skills of one data source `userId` can see, with statistics from their
 * own executions, feedback and analyses.
 */
export async function listSkills(
  userId: string,
  opts?: { project?: string },
  sourceId?: string,
): Promise<SkillSummary[]> {
  await autoRegisterFromSessions(userId, sourceId);

  const projectFilter = opts?.project
    ? sql`AND project = ${opts.project}`
    : sql``;

  // Feedback counts per skill come from every feedback item in the sessions
  // that ran it, so feedback on a skill's sub-agents counts too.
  // Ordered by byte value, not by the server's locale, so uppercase names
  // sort before lowercase ones.
  const rows = await rawRows(sql`
    WITH s AS (
      SELECT * FROM skills
      WHERE source_id = ${sourceIdFor(sourceId)} ${projectFilter}
        AND ${skillVisibleTo(userId, skills.id)}
    ),
    my_exec AS (
      SELECT se.* FROM skill_executions se
      JOIN conversations c ON c.id = se.session_id AND c.user_id = ${userId}
      WHERE se.skill_id IN (SELECT id FROM s)
    ),
    my_cycles AS (
      SELECT * FROM skill_analysis_cycles
      WHERE user_id = ${userId} AND skill_id IN (SELECT id FROM s)
    )
    SELECT
      s.*,
      COALESCE(exec_stats.total_executions, 0) AS total_executions,
      COALESCE(exec_stats.total_sessions, 0) AS total_sessions,
      COALESCE(exec_stats.avg_duration_ms, 0) AS avg_duration_ms,
      exec_stats.last_execution_at,
      cycle_stats.last_analysis_at,
      cycle_stats.last_analysis_status,
      COALESCE(fb_stats.total_feedback, 0) AS total_feedback,
      COALESCE(since_cycle.execs_since_cycle, 0) AS execs_since_cycle
    FROM s
    LEFT JOIN (
      SELECT
        skill_id,
        COUNT(*)::int AS total_executions,
        COUNT(DISTINCT session_id)::int AS total_sessions,
        AVG(duration_ms)::float8 AS avg_duration_ms,
        MAX(timestamp) AS last_execution_at
      FROM my_exec
      GROUP BY skill_id
    ) exec_stats ON exec_stats.skill_id = s.id
    LEFT JOIN (
      SELECT
        skill_id,
        MAX(created_at) AS last_analysis_at,
        (SELECT status FROM my_cycles sac2
         WHERE sac2.skill_id = sac.skill_id
         ORDER BY sac2.created_at DESC LIMIT 1) AS last_analysis_status
      FROM my_cycles sac
      GROUP BY skill_id
    ) cycle_stats ON cycle_stats.skill_id = s.id
    LEFT JOIN (
      SELECT se.skill_id, COUNT(DISTINCT fi.id)::int AS total_feedback
      FROM my_exec se
      INNER JOIN feedback_items fi
        ON fi.session_id = se.session_id AND fi.user_id = ${userId}
      GROUP BY se.skill_id
    ) fb_stats ON fb_stats.skill_id = s.id
    LEFT JOIN (
      SELECT se.skill_id, COUNT(*)::int AS execs_since_cycle
      FROM my_exec se
      LEFT JOIN (
        SELECT skill_id, MAX(completed_at) AS last_completed
        FROM my_cycles
        WHERE status IN ('completed', 'failed')
        GROUP BY skill_id
      ) lc ON lc.skill_id = se.skill_id
      WHERE (lc.last_completed IS NULL OR se.timestamp > lc.last_completed)
      GROUP BY se.skill_id
    ) since_cycle ON since_cycle.skill_id = s.id
    ORDER BY s.project COLLATE "C", s.name COLLATE "C"
  `);

  return rows.map((row) => ({
    ...mapSkillRow({
      id: row.id as string,
      sourceId: row.source_id as string,
      project: row.project as string,
      name: row.name as string,
      description: row.description as string | null,
      version: row.version as number | null,
      selfHealingEnabled: row.self_healing_enabled as boolean | null,
      selfHealingMode: row.self_healing_mode as string | null,
      selfHealingThreshold: row.self_healing_threshold as number | null,
      executionsSinceLastCycle: row.executions_since_last_cycle as
        number | null,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    }),
    executionsSinceLastCycle: toNum(row.execs_since_cycle) ?? 0,
    totalExecutions: toNum(row.total_executions) ?? 0,
    totalSessions: toNum(row.total_sessions) ?? 0,
    totalFeedback: toNum(row.total_feedback) ?? 0,
    avgDurationMs: Math.round(toNum(row.avg_duration_ms) ?? 0),
    lastExecutionAt: toIso(toNum(row.last_execution_at)),
    lastAnalysisAt: toIso(toNum(row.last_analysis_at)),
    lastAnalysisStatus: (row.last_analysis_status as AnalysisStatus) ?? null,
  }));
}

/** The user's feedback items anywhere in a session, per execution row. */
const liveFeedbackCount = (userId: string) =>
  sql<number>`(
    SELECT COUNT(*) FROM feedback_items fi
    WHERE fi.session_id = ${skillExecutions.sessionId}
      AND fi.user_id = ${userId}
  )`.mapWith(Number);

/** The name a feedback item is shown under: its own, else its agent's. */
const feedbackAgentName = sql<string>`COALESCE(${feedbackItemsTable.agentName}, ${agents.description}, ${feedbackItemsTable.agentId})`;

function mapFeedbackItem(row: {
  id: string;
  sessionId: string;
  agentId: string;
  category: string;
  text: string;
  createdAt: number;
  agentName: string;
}): SkillFeedbackItem {
  const meta = categoryMeta(row.category);
  return {
    id: row.id,
    sessionId: row.sessionId,
    agentId: row.agentId,
    agentName: row.agentName,
    category: row.category,
    categoryLabel: meta.label,
    categoryColor: meta.color,
    text: row.text,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

/**
 * A skill with the user's own executions, feedback, cycles and documents of
 * it; null when `userId` cannot see the skill.
 */
export async function getSkillDetail(
  userId: string,
  skillId: string,
  sourceId?: string,
): Promise<SkillDetailData | null> {
  const db = getDb();

  const [skillRow] = await db
    .select({ project: skills.project })
    .from(skills)
    .where(and(eq(skills.id, skillId), skillVisibleTo(userId, skills.id)));
  if (!skillRow) return null;

  const skillList = await listSkills(
    userId,
    { project: skillRow.project },
    sourceId,
  );
  const skillSummary = skillList.find((s) => s.id === skillId);
  if (!skillSummary) return null;

  // Feedback is gathered per session, so feedback on the skill's sub-agents
  // in the same session counts too. Only the user's own sessions count.
  const skillSessions = db
    .selectDistinct({ sessionId: skillExecutions.sessionId })
    .from(skillExecutions)
    .innerJoin(conversations, sessionOwnedBy(userId, skillExecutions.sessionId))
    .where(eq(skillExecutions.skillId, skillId));
  const myFeedback = and(
    eq(feedbackItemsTable.userId, userId),
    inArray(feedbackItemsTable.sessionId, skillSessions),
  );

  const feedbackColumns = {
    id: feedbackItemsTable.id,
    sessionId: feedbackItemsTable.sessionId,
    agentId: feedbackItemsTable.agentId,
    category: feedbackItemsTable.category,
    text: feedbackItemsTable.text,
    createdAt: feedbackItemsTable.createdAt,
    agentName: feedbackAgentName,
  };

  const [
    execRows,
    fbRows,
    fbAgentRows,
    feedbackItemRows,
    cycleRows,
    improvementRows,
    projectContextFiles,
    contextFiles,
  ] = await Promise.all([
    // The newest 200 executions: the first 100 are the recent ones.
    db
      .select({
        ...getTableColumns(skillExecutions),
        agentName: agents.description,
        liveFeedbackCount: liveFeedbackCount(userId),
      })
      .from(skillExecutions)
      .innerJoin(
        conversations,
        sessionOwnedBy(userId, skillExecutions.sessionId),
      )
      .leftJoin(agents, eq(agents.id, skillExecutions.agentId))
      .where(eq(skillExecutions.skillId, skillId))
      .orderBy(desc(skillExecutions.timestamp), asc(skillExecutions.id))
      .limit(200),
    db
      .select({ category: feedbackItemsTable.category, count: count() })
      .from(feedbackItemsTable)
      .where(myFeedback)
      .groupBy(feedbackItemsTable.category)
      .orderBy(desc(count()), asc(feedbackItemsTable.category)),
    db
      .select({ agentName: feedbackAgentName, count: count() })
      .from(feedbackItemsTable)
      .leftJoin(agents, eq(agents.id, feedbackItemsTable.agentId))
      .where(myFeedback)
      .groupBy(feedbackAgentName)
      .orderBy(desc(count()), asc(feedbackAgentName))
      .limit(20),
    db
      .select(feedbackColumns)
      .from(feedbackItemsTable)
      .leftJoin(agents, eq(agents.id, feedbackItemsTable.agentId))
      .where(myFeedback)
      .orderBy(desc(feedbackItemsTable.createdAt), asc(feedbackItemsTable.id))
      .limit(200),
    db
      .select()
      .from(skillAnalysisCycles)
      .where(
        and(
          eq(skillAnalysisCycles.skillId, skillId),
          eq(skillAnalysisCycles.userId, userId),
        ),
      )
      .orderBy(desc(skillAnalysisCycles.createdAt)),
    // Improvement cycles from sessions that executed this skill
    db
      .select()
      .from(improvementCyclesTable)
      .where(
        and(
          eq(improvementCyclesTable.userId, userId),
          inArray(improvementCyclesTable.sessionId, skillSessions),
        ),
      )
      .orderBy(desc(improvementCyclesTable.createdAt))
      .limit(100),
    listProjectContextFiles(userId, skillRow.project, sourceId),
    listContextFiles(userId, skillId),
  ]);

  const recentExecutions: SkillExecution[] = execRows
    .slice(0, 100)
    .map((row) => ({
      id: row.id,
      skillId: row.skillId,
      sessionId: row.sessionId,
      agentId: row.agentId,
      invocationId: row.invocationId,
      timestamp: new Date(row.timestamp).toISOString(),
      durationMs: row.durationMs ?? null,
      args: row.args ?? null,
      feedbackCount: row.liveFeedbackCount ?? 0,
    }));

  const totalFb = fbRows.reduce((sum, r) => sum + r.count, 0);
  const feedbackByCategory: SkillFeedbackAggregate[] = fbRows.map((row) => {
    const meta = categoryMeta(row.category);
    return {
      category: row.category,
      label: meta.label,
      count: row.count,
      percentage: totalFb > 0 ? Math.round((row.count / totalFb) * 100) : 0,
      color: meta.color,
    };
  });

  const feedbackItems = feedbackItemRows.map(mapFeedbackItem);

  const improvementCycles = improvementRows.map((row) => ({
    id: row.id,
    sessionId: row.sessionId,
    cycleNumber: row.cycleNumber,
    feedbackIds: (row.feedbackIds as string[] | null) ?? [],
    generatedPrompt: row.generatedPrompt,
    claudeResponse: row.claudeResponse ?? null,
    status: row.status as string,
    createdAt: new Date(row.createdAt).toISOString(),
    completedAt: row.completedAt
      ? new Date(row.completedAt).toISOString()
      : null,
    // The API has always sent this as a JSON string.
    fileChanges:
      row.fileChanges == null ? null : JSON.stringify(row.fileChanges),
  }));

  // Feedback that improvement cycles addressed but the list above missed
  const existingFbIds = new Set(feedbackItems.map((f) => f.id));
  const missingFbIds = [
    ...new Set(improvementCycles.flatMap((ic) => ic.feedbackIds)),
  ].filter((id) => !existingFbIds.has(id));

  if (missingFbIds.length > 0) {
    const extraFbRows = await db
      .select(feedbackColumns)
      .from(feedbackItemsTable)
      .leftJoin(agents, eq(agents.id, feedbackItemsTable.agentId))
      .where(
        and(
          eq(feedbackItemsTable.userId, userId),
          inArray(feedbackItemsTable.id, missingFbIds),
        ),
      );
    feedbackItems.push(...extraFbRows.map(mapFeedbackItem));
  }

  return {
    skill: skillSummary,
    recentExecutions,
    feedbackItems,
    feedbackByCategory,
    feedbackByAgent: fbAgentRows.map((r) => ({
      agentName: r.agentName,
      count: r.count,
    })),
    analysisCycles: cycleRows.map(mapAnalysisCycleRow),
    improvementCycles,
    projectContextFiles,
    contextFiles,
    executionsBySession: execRows.map((row) => ({
      sessionId: row.sessionId,
      timestamp: new Date(row.timestamp).toISOString(),
      agentId: row.agentId,
      agentName: row.agentName ?? null,
      durationMs: row.durationMs ?? null,
      feedbackCount: row.liveFeedbackCount ?? 0,
    })),
  };
}

/**
 * Changes a skill's settings; null when `userId` cannot see it. The settings
 * are on the shared skill row, so everyone who can see the skill shares them
 * until skills get a scope (step 6, D-11).
 */
export async function updateSkillConfig(
  userId: string,
  skillId: string,
  updates: Partial<
    Pick<
      Skill,
      | 'selfHealingEnabled'
      | 'selfHealingMode'
      | 'selfHealingThreshold'
      | 'description'
    >
  >,
): Promise<Skill | null> {
  const set: Partial<typeof skills.$inferInsert> = { updatedAt: Date.now() };
  if (updates.selfHealingEnabled !== undefined)
    set.selfHealingEnabled = !!updates.selfHealingEnabled;
  if (updates.selfHealingMode !== undefined)
    set.selfHealingMode = updates.selfHealingMode;
  if (updates.selfHealingThreshold !== undefined)
    set.selfHealingThreshold = updates.selfHealingThreshold;
  if (updates.description !== undefined) set.description = updates.description;

  const [updated] = await getDb()
    .update(skills)
    .set(set)
    .where(and(eq(skills.id, skillId), skillVisibleTo(userId, skills.id)))
    .returning();
  return updated ? mapSkillRow(updated) : null;
}

/** Whether the user's executions since their last analysis reached the skill's threshold. */
export async function checkSelfHealingThreshold(
  userId: string,
  skillId: string,
): Promise<boolean> {
  if (!(await isSkillVisible(userId, skillId))) return false;
  const db = getDb();
  const [skill] = await db
    .select({
      enabled: skills.selfHealingEnabled,
      threshold: skills.selfHealingThreshold,
    })
    .from(skills)
    .where(eq(skills.id, skillId));
  if (!skill || !skill.enabled) return false;

  const [lastCompleted] = await db
    .select({ t: max(skillAnalysisCycles.completedAt) })
    .from(skillAnalysisCycles)
    .where(
      and(
        eq(skillAnalysisCycles.skillId, skillId),
        eq(skillAnalysisCycles.userId, userId),
        inArray(skillAnalysisCycles.status, ['completed', 'failed']),
      ),
    );

  const [{ c }] = await db
    .select({ c: count() })
    .from(skillExecutions)
    .innerJoin(conversations, sessionOwnedBy(userId, skillExecutions.sessionId))
    .where(
      and(
        eq(skillExecutions.skillId, skillId),
        lastCompleted?.t
          ? gt(skillExecutions.timestamp, lastCompleted.t)
          : undefined,
      ),
    );

  return c >= (skill.threshold ?? 5);
}

/**
 * One page of the user's executions of a skill, newest first, with the total
 * for paging; null when `userId` cannot see the skill.
 */
export async function listSkillExecutions(
  userId: string,
  skillId: string,
  { limit, offset }: { limit: number; offset: number },
): Promise<{ executions: SkillExecution[]; total: number } | null> {
  if (!(await isSkillVisible(userId, skillId))) return null;
  const db = getDb();

  const [[totalRow], rows] = await Promise.all([
    db
      .select({ count: count() })
      .from(skillExecutions)
      .innerJoin(
        conversations,
        sessionOwnedBy(userId, skillExecutions.sessionId),
      )
      .where(eq(skillExecutions.skillId, skillId)),
    db
      .select({
        ...getTableColumns(skillExecutions),
        agentName: agents.description,
        liveFeedbackCount: liveFeedbackCount(userId),
      })
      .from(skillExecutions)
      .innerJoin(
        conversations,
        sessionOwnedBy(userId, skillExecutions.sessionId),
      )
      .leftJoin(agents, eq(agents.id, skillExecutions.agentId))
      .where(eq(skillExecutions.skillId, skillId))
      .orderBy(desc(skillExecutions.timestamp), asc(skillExecutions.id))
      .limit(limit)
      .offset(offset),
  ]);

  const executions = rows.map((row) => ({
    id: row.id,
    skillId: row.skillId,
    sessionId: row.sessionId,
    agentId: row.agentId,
    agentName: row.agentName ?? null,
    invocationId: row.invocationId,
    timestamp: new Date(row.timestamp).toISOString(),
    durationMs: row.durationMs ?? null,
    args: row.args ?? null,
    feedbackCount: row.liveFeedbackCount ?? 0,
  }));

  return { executions, total: totalRow.count };
}

/**
 * Ids of the user's feedback left on agents that ran the skill; an analysis
 * cycle records them.
 */
export async function listSkillFeedbackIds(
  userId: string,
  skillId: string,
): Promise<string[]> {
  // Distinct: an agent that ran the skill twice would list its feedback twice.
  const rows = await getDb()
    .selectDistinct({ id: feedbackItemsTable.id })
    .from(feedbackItemsTable)
    .innerJoin(
      skillExecutions,
      and(
        eq(feedbackItemsTable.sessionId, skillExecutions.sessionId),
        eq(feedbackItemsTable.agentId, skillExecutions.agentId),
      ),
    )
    .where(
      and(
        eq(skillExecutions.skillId, skillId),
        eq(feedbackItemsTable.userId, userId),
      ),
    );
  return rows.map((r) => r.id);
}
