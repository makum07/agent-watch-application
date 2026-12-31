import crypto from 'crypto';
import { and, desc, eq, inArray, lt, max, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { skillAnalysisCycles } from '@/lib/db/schema/skills';
import { stripNul } from '@/lib/db/write-helpers';
import type {
  AnalysisRecommendation,
  AnalysisStatus,
  PhaseGrowthOpportunity,
  SkillAnalysisCycle,
  SkillGrowthOpportunity,
} from '@/types/skills';
import type { StreamEntry } from '@/types/feedback';

// Stores a skill's analysis cycles.

type CycleRow = typeof skillAnalysisCycles.$inferSelect;

export function mapAnalysisCycleRow(row: CycleRow): SkillAnalysisCycle {
  return {
    id: row.id,
    skillId: row.skillId,
    cycleNumber: row.cycleNumber,
    triggerType:
      (row.triggerType as SkillAnalysisCycle['triggerType']) ?? 'manual',
    sessionsAnalyzed: (row.sessionsAnalyzed as string[] | null) ?? [],
    feedbackAnalyzed: (row.feedbackAnalyzed as string[] | null) ?? [],
    analysisPrompt: row.analysisPrompt,
    analysisResponse: row.analysisResponse ?? null,
    fixPrompt: row.fixPrompt ?? null,
    recommendations:
      (row.recommendations as AnalysisRecommendation[] | null) ?? null,
    currentStatus: row.currentStatus ?? null,
    growthOpportunities:
      (row.growthOpportunities as SkillGrowthOpportunity[] | null) ?? null,
    phaseGrowthOpportunities:
      (row.phaseGrowthOpportunities as PhaseGrowthOpportunity[] | null) ?? null,
    status: (row.status as AnalysisStatus) ?? 'pending',
    createdAt: new Date(row.createdAt).toISOString(),
    completedAt: row.completedAt
      ? new Date(row.completedAt).toISOString()
      : null,
    streamEntries: (row.streamEntries as StreamEntry[] | null) ?? null,
    model: row.model ?? null,
    cliSessionId: row.cliSessionId ?? null,
  };
}

/**
 * Records a new cycle in the 'analyzing' state, numbered after the skill's
 * last one. A per-skill lock around the number and the insert keeps two
 * analyses started at once from sharing a number.
 */
export async function createAnalysisCycle(
  skillId: string,
  triggerType: 'manual' | 'auto_threshold',
  prompt: string,
  sessionsAnalyzed: string[],
  feedbackAnalyzed: string[],
): Promise<SkillAnalysisCycle> {
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`skill-analysis-cycle:${skillId}`}))`,
    );
    const [last] = await tx
      .select({ n: max(skillAnalysisCycles.cycleNumber) })
      .from(skillAnalysisCycles)
      .where(eq(skillAnalysisCycles.skillId, skillId));
    const [row] = await tx
      .insert(skillAnalysisCycles)
      .values({
        id: crypto.randomUUID(),
        skillId,
        cycleNumber: (last?.n ?? 0) + 1,
        triggerType,
        sessionsAnalyzed,
        feedbackAnalyzed,
        analysisPrompt: stripNul(prompt),
        status: 'analyzing',
        createdAt: Date.now(),
      })
      .returning();
    return mapAnalysisCycleRow(row);
  });
}

export type AnalysisCycleUpdate = Partial<
  Pick<
    SkillAnalysisCycle,
    | 'analysisResponse'
    | 'fixPrompt'
    | 'recommendations'
    | 'currentStatus'
    | 'growthOpportunities'
    | 'phaseGrowthOpportunities'
    | 'status'
    | 'streamEntries'
    | 'model'
    | 'cliSessionId'
  >
>;

export async function updateAnalysisCycle(
  cycleId: string,
  updates: AnalysisCycleUpdate,
): Promise<void> {
  const set: Partial<typeof skillAnalysisCycles.$inferInsert> = {};

  if (updates.analysisResponse !== undefined)
    set.analysisResponse = updates.analysisResponse;
  if (updates.fixPrompt !== undefined) set.fixPrompt = updates.fixPrompt;
  if (updates.recommendations !== undefined)
    set.recommendations = updates.recommendations;
  if (updates.currentStatus !== undefined)
    set.currentStatus = updates.currentStatus;
  if (updates.growthOpportunities !== undefined)
    set.growthOpportunities = updates.growthOpportunities || null;
  if (updates.phaseGrowthOpportunities !== undefined)
    set.phaseGrowthOpportunities = updates.phaseGrowthOpportunities || null;
  if (updates.streamEntries !== undefined)
    set.streamEntries = updates.streamEntries || null;
  if (updates.status !== undefined) {
    set.status = updates.status;
    if (
      updates.status === 'completed' ||
      updates.status === 'failed' ||
      updates.status === 'cancelled'
    ) {
      set.completedAt = Date.now();
    }
  }
  if (updates.model !== undefined) set.model = updates.model;
  if (updates.cliSessionId !== undefined)
    set.cliSessionId = updates.cliSessionId;

  if (Object.keys(set).length === 0) return;
  // Most of this comes from Claude's stream, which may carry NUL characters
  // that Postgres text and jsonb reject.
  await getDb()
    .update(skillAnalysisCycles)
    .set(stripNul(set))
    .where(eq(skillAnalysisCycles.id, cycleId));
}

export async function deleteAnalysisCycle(cycleId: string): Promise<void> {
  await getDb()
    .delete(skillAnalysisCycles)
    .where(eq(skillAnalysisCycles.id, cycleId));
}

export async function getAnalysisCycle(
  cycleId: string,
): Promise<SkillAnalysisCycle | null> {
  const [row] = await getDb()
    .select()
    .from(skillAnalysisCycles)
    .where(eq(skillAnalysisCycles.id, cycleId));
  return row ? mapAnalysisCycleRow(row) : null;
}

/** A skill's cycles, newest first, after failing runs that went stale. */
export async function listAnalysisCycles(
  skillId: string,
): Promise<SkillAnalysisCycle[]> {
  const db = getDb();

  const STALE_THRESHOLD_MS = 10 * 60 * 1000;
  const now = Date.now();
  await db
    .update(skillAnalysisCycles)
    .set({ status: 'failed', completedAt: now })
    .where(
      and(
        eq(skillAnalysisCycles.skillId, skillId),
        inArray(skillAnalysisCycles.status, ['analyzing', 'applying']),
        lt(skillAnalysisCycles.createdAt, now - STALE_THRESHOLD_MS),
      ),
    );

  const rows = await db
    .select()
    .from(skillAnalysisCycles)
    .where(eq(skillAnalysisCycles.skillId, skillId))
    .orderBy(desc(skillAnalysisCycles.createdAt));
  return rows.map(mapAnalysisCycleRow);
}
