import crypto from 'crypto';
import { getDatabase } from '@/lib/db/database';
import type { SkillAnalysisCycle, AnalysisStatus } from '@/types/skills';

// Stores a skill's analysis cycles.

export function mapAnalysisCycleRow(
  row: Record<string, unknown>,
): SkillAnalysisCycle {
  return {
    id: row.id as string,
    skillId: row.skill_id as string,
    cycleNumber: row.cycle_number as number,
    triggerType: (row.trigger_type as 'manual' | 'auto_threshold') ?? 'manual',
    sessionsAnalyzed: JSON.parse((row.sessions_analyzed as string) || '[]'),
    feedbackAnalyzed: JSON.parse((row.feedback_analyzed as string) || '[]'),
    analysisPrompt: row.analysis_prompt as string,
    analysisResponse: (row.analysis_response as string) ?? null,
    fixPrompt: (row.fix_prompt as string) ?? null,
    recommendations: row.recommendations
      ? JSON.parse(row.recommendations as string)
      : null,
    currentStatus: (row.current_status as string) ?? null,
    growthOpportunities: row.growth_opportunities
      ? JSON.parse(row.growth_opportunities as string)
      : null,
    phaseGrowthOpportunities: row.phase_growth_opportunities
      ? JSON.parse(row.phase_growth_opportunities as string)
      : null,
    status: (row.status as AnalysisStatus) ?? 'pending',
    createdAt: new Date(row.created_at as number).toISOString(),
    completedAt: row.completed_at
      ? new Date(row.completed_at as number).toISOString()
      : null,
    streamEntries: row.stream_entries
      ? JSON.parse(row.stream_entries as string)
      : null,
    model: (row.model as string) ?? null,
    cliSessionId: (row.cli_session_id as string) ?? null,
  };
}

export function getNextCycleNumber(skillId: string, sourceId?: string): number {
  const db = getDatabase(sourceId);
  const row = db
    .prepare(
      'SELECT MAX(cycle_number) as max_num FROM skill_analysis_cycles WHERE skill_id = ?',
    )
    .get(skillId) as { max_num: number | null };
  return (row?.max_num ?? 0) + 1;
}

export function createAnalysisCycle(
  skillId: string,
  cycleNumber: number,
  triggerType: 'manual' | 'auto_threshold',
  prompt: string,
  sessionsAnalyzed: string[],
  feedbackAnalyzed: string[],
  sourceId?: string,
): SkillAnalysisCycle {
  const db = getDatabase(sourceId);
  const id = crypto.randomUUID();
  const now = Date.now();

  db.prepare(
    `
    INSERT INTO skill_analysis_cycles
    (id, skill_id, cycle_number, trigger_type, sessions_analyzed, feedback_analyzed, analysis_prompt, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'analyzing', ?)
  `,
  ).run(
    id,
    skillId,
    cycleNumber,
    triggerType,
    JSON.stringify(sessionsAnalyzed),
    JSON.stringify(feedbackAnalyzed),
    prompt,
    now,
  );

  return {
    id,
    skillId,
    cycleNumber,
    triggerType,
    sessionsAnalyzed,
    feedbackAnalyzed,
    analysisPrompt: prompt,
    analysisResponse: null,
    fixPrompt: null,
    recommendations: null,
    currentStatus: null,
    growthOpportunities: null,
    phaseGrowthOpportunities: null,
    status: 'analyzing',
    createdAt: new Date(now).toISOString(),
    completedAt: null,
    streamEntries: null,
    model: null,
    cliSessionId: null,
  };
}

export function updateAnalysisCycle(
  cycleId: string,
  updates: Partial<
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
  >,
  sourceId?: string,
): void {
  const db = getDatabase(sourceId);
  const fields: string[] = [];
  const values: unknown[] = [];

  if (updates.analysisResponse !== undefined) {
    fields.push('analysis_response = ?');
    values.push(updates.analysisResponse);
  }
  if (updates.fixPrompt !== undefined) {
    fields.push('fix_prompt = ?');
    values.push(updates.fixPrompt);
  }
  if (updates.recommendations !== undefined) {
    fields.push('recommendations = ?');
    values.push(JSON.stringify(updates.recommendations));
  }
  if (updates.currentStatus !== undefined) {
    fields.push('current_status = ?');
    values.push(updates.currentStatus);
  }
  if (updates.growthOpportunities !== undefined) {
    fields.push('growth_opportunities = ?');
    values.push(
      updates.growthOpportunities
        ? JSON.stringify(updates.growthOpportunities)
        : null,
    );
  }
  if (updates.phaseGrowthOpportunities !== undefined) {
    fields.push('phase_growth_opportunities = ?');
    values.push(
      updates.phaseGrowthOpportunities
        ? JSON.stringify(updates.phaseGrowthOpportunities)
        : null,
    );
  }
  if (updates.streamEntries !== undefined) {
    fields.push('stream_entries = ?');
    values.push(
      updates.streamEntries ? JSON.stringify(updates.streamEntries) : null,
    );
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
    if (
      updates.status === 'completed' ||
      updates.status === 'failed' ||
      updates.status === 'cancelled'
    ) {
      fields.push('completed_at = ?');
      values.push(Date.now());
    }
  }
  if (updates.model !== undefined) {
    fields.push('model = ?');
    values.push(updates.model);
  }
  if (updates.cliSessionId !== undefined) {
    fields.push('cli_session_id = ?');
    values.push(updates.cliSessionId);
  }

  if (fields.length === 0) return;

  values.push(cycleId);
  db.prepare(
    `UPDATE skill_analysis_cycles SET ${fields.join(', ')} WHERE id = ?`,
  ).run(...values);
}

export function deleteAnalysisCycle(cycleId: string, sourceId?: string): void {
  const db = getDatabase(sourceId);
  db.prepare('DELETE FROM skill_analysis_cycles WHERE id = ?').run(cycleId);
}

export function getAnalysisCycle(
  cycleId: string,
  sourceId?: string,
): SkillAnalysisCycle | null {
  const db = getDatabase(sourceId);
  const row = db
    .prepare('SELECT * FROM skill_analysis_cycles WHERE id = ?')
    .get(cycleId) as Record<string, unknown> | undefined;
  return row ? mapAnalysisCycleRow(row) : null;
}

export function listAnalysisCycles(
  skillId: string,
  sourceId?: string,
): SkillAnalysisCycle[] {
  const db = getDatabase(sourceId);

  const STALE_THRESHOLD_MS = 10 * 60 * 1000;
  const cutoff = Date.now() - STALE_THRESHOLD_MS;
  db.prepare(
    `
    UPDATE skill_analysis_cycles
    SET status = 'failed', completed_at = ?
    WHERE skill_id = ? AND status IN ('analyzing', 'applying') AND created_at < ?
  `,
  ).run(Date.now(), skillId, cutoff);

  const rows = db
    .prepare(
      'SELECT * FROM skill_analysis_cycles WHERE skill_id = ? ORDER BY created_at DESC',
    )
    .all(skillId) as Array<Record<string, unknown>>;
  return rows.map(mapAnalysisCycleRow);
}
