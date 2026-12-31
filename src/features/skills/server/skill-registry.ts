import { getDatabase } from '@/lib/db/database';
import { FEEDBACK_CATEGORIES } from '@/types/feedback';
import { listProjectContextFiles } from './project-context';
import type {
  Skill,
  SkillSummary,
  SkillExecution,
  SkillDetailData,
  SkillFeedbackAggregate,
  SelfHealingMode,
  AnalysisStatus,
} from '@/types/skills';
import { autoRegisterFromSessions } from './skill-sync';
import { mapAnalysisCycleRow } from './skill-analysis-cycles';
import { listContextFiles } from './skill-documents';

// Reads skills and their executions, feedback and settings for the skills pages.

function toIso(ts: number | null): string | null {
  return ts ? new Date(ts).toISOString() : null;
}

function mapSkillRow(row: Record<string, unknown>): Skill {
  return {
    id: row.id as string,
    project: row.project as string,
    name: row.name as string,
    description: (row.description as string) ?? null,
    version: (row.version as number) ?? 1,
    selfHealingEnabled: !!(row.self_healing_enabled as number),
    selfHealingMode:
      (row.self_healing_mode as SelfHealingMode) ?? 'analysis_only',
    selfHealingThreshold: (row.self_healing_threshold as number) ?? 5,
    executionsSinceLastCycle: (row.executions_since_last_cycle as number) ?? 0,
    createdAt: new Date(row.created_at as number).toISOString(),
    updatedAt: new Date(row.updated_at as number).toISOString(),
  };
}

export async function listSkills(
  opts?: { project?: string },
  sourceId?: string,
): Promise<SkillSummary[]> {
  await autoRegisterFromSessions(sourceId);
  const db = getDatabase(sourceId);

  let query = `
    SELECT
      s.*,
      COALESCE(exec_stats.total_executions, 0) as total_executions,
      COALESCE(exec_stats.total_sessions, 0) as total_sessions,
      COALESCE(exec_stats.avg_duration_ms, 0) as avg_duration_ms,
      exec_stats.last_execution_at,
      cycle_stats.last_analysis_at,
      cycle_stats.last_analysis_status,
      cycle_stats.last_completed_at,
      COALESCE(fb_stats.total_feedback, 0) as total_feedback,
      COALESCE(since_cycle.execs_since_cycle, 0) as execs_since_cycle
    FROM skills s
    LEFT JOIN (
      SELECT
        skill_id,
        COUNT(*) as total_executions,
        COUNT(DISTINCT session_id) as total_sessions,
        AVG(duration_ms) as avg_duration_ms,
        MAX(timestamp) as last_execution_at
      FROM skill_executions
      GROUP BY skill_id
    ) exec_stats ON exec_stats.skill_id = s.id
    LEFT JOIN (
      SELECT
        skill_id,
        MAX(created_at) as last_analysis_at,
        MAX(CASE WHEN status IN ('completed','failed') THEN completed_at END) as last_completed_at,
        (SELECT status FROM skill_analysis_cycles sac2
         WHERE sac2.skill_id = sac.skill_id
         ORDER BY sac2.created_at DESC LIMIT 1) as last_analysis_status
      FROM skill_analysis_cycles sac
      GROUP BY skill_id
    ) cycle_stats ON cycle_stats.skill_id = s.id
    LEFT JOIN (
      SELECT
        skill_id,
        COUNT(DISTINCT fi_id) as total_feedback
      FROM (
        SELECT DISTINCT se.skill_id, fi.id AS fi_id
        FROM skill_executions se
        INNER JOIN feedback_items fi ON fi.session_id = se.session_id
      )
      GROUP BY skill_id
    ) fb_stats ON fb_stats.skill_id = s.id
    LEFT JOIN (
      SELECT
        se.skill_id,
        COUNT(*) as execs_since_cycle
      FROM skill_executions se
      LEFT JOIN (
        SELECT skill_id, MAX(completed_at) as last_completed
        FROM skill_analysis_cycles
        WHERE status IN ('completed', 'failed')
        GROUP BY skill_id
      ) lc ON lc.skill_id = se.skill_id
      WHERE lc.last_completed IS NULL OR se.timestamp > lc.last_completed
      GROUP BY se.skill_id
    ) since_cycle ON since_cycle.skill_id = s.id
  `;

  const params: unknown[] = [];
  if (opts?.project) {
    query += ' WHERE s.project = ?';
    params.push(opts.project);
  }

  query += ' ORDER BY s.project, s.name';

  const rows = db.prepare(query).all(...params) as Array<
    Record<string, unknown>
  >;

  return rows.map((row) => ({
    ...mapSkillRow(row),
    executionsSinceLastCycle: (row.execs_since_cycle as number) ?? 0,
    totalExecutions: (row.total_executions as number) ?? 0,
    totalSessions: (row.total_sessions as number) ?? 0,
    totalFeedback: (row.total_feedback as number) ?? 0,
    avgDurationMs: Math.round((row.avg_duration_ms as number) ?? 0),
    lastExecutionAt: toIso(row.last_execution_at as number | null),
    lastAnalysisAt: toIso(row.last_analysis_at as number | null),
    lastAnalysisStatus: (row.last_analysis_status as AnalysisStatus) ?? null,
  }));
}

export async function getSkillDetail(
  skillId: string,
  sourceId?: string,
): Promise<SkillDetailData | null> {
  const db = getDatabase(sourceId);

  const skillRow = db
    .prepare('SELECT * FROM skills WHERE id = ?')
    .get(skillId) as Record<string, unknown> | undefined;
  if (!skillRow) return null;

  const skills = await listSkills(
    { project: skillRow.project as string },
    sourceId,
  );
  const skillSummary = skills.find((s) => s.id === skillId);
  if (!skillSummary) return null;

  // Recent executions — feedback count computed dynamically per execution
  const execRows = db
    .prepare(
      `
    SELECT se.*, a.description as agent_name,
           (SELECT COUNT(*) FROM feedback_items fi
            WHERE fi.session_id = se.session_id) as live_feedback_count
    FROM skill_executions se
    LEFT JOIN agents a ON a.id = se.agent_id
    WHERE se.skill_id = ?
    ORDER BY se.timestamp DESC
    LIMIT 100
  `,
    )
    .all(skillId) as Array<Record<string, unknown>>;

  const recentExecutions: SkillExecution[] = execRows.map((row) => ({
    id: row.id as string,
    skillId: row.skill_id as string,
    sessionId: row.session_id as string,
    agentId: row.agent_id as string,
    invocationId: row.invocation_id as string,
    timestamp: new Date(row.timestamp as number).toISOString(),
    durationMs: (row.duration_ms as number) ?? null,
    args: (row.args as string) ?? null,
    feedbackCount: (row.live_feedback_count as number) ?? 0,
  }));

  // Feedback by category — includes feedback from skill sub-agents in the same session
  const fbRows = db
    .prepare(
      `
    SELECT fi.category, COUNT(DISTINCT fi.id) as count
    FROM feedback_items fi
    INNER JOIN skill_executions se ON fi.session_id = se.session_id
    WHERE se.skill_id = ?
    GROUP BY fi.category
    ORDER BY count DESC
  `,
    )
    .all(skillId) as Array<{ category: string; count: number }>;

  const totalFb = fbRows.reduce((sum, r) => sum + r.count, 0);
  const feedbackByCategory: SkillFeedbackAggregate[] = fbRows.map((row) => {
    const meta = FEEDBACK_CATEGORIES.find((c) => c.value === row.category);
    return {
      category: row.category,
      label: meta?.label ?? row.category,
      count: row.count,
      percentage: totalFb > 0 ? Math.round((row.count / totalFb) * 100) : 0,
      color: meta?.color ?? '#8b949e',
    };
  });

  // Feedback by agent — includes feedback from skill sub-agents in the same session
  const fbAgentRows = db
    .prepare(
      `
    SELECT COALESCE(fi.agent_name, a.description, fi.agent_id) as agent_name, COUNT(DISTINCT fi.id) as count
    FROM feedback_items fi
    INNER JOIN skill_executions se ON fi.session_id = se.session_id
    LEFT JOIN agents a ON a.id = fi.agent_id
    WHERE se.skill_id = ?
    GROUP BY agent_name
    ORDER BY count DESC
    LIMIT 20
  `,
    )
    .all(skillId) as Array<{ agent_name: string; count: number }>;

  // Individual feedback items with session context (session-level join catches sub-agent feedback)
  const feedbackItemRows = db
    .prepare(
      `
    SELECT DISTINCT fi.id, fi.session_id, fi.agent_id, fi.category, fi.text, fi.created_at,
           COALESCE(fi.agent_name, a.description, fi.agent_id) as agent_name
    FROM feedback_items fi
    INNER JOIN skill_executions se ON fi.session_id = se.session_id
    LEFT JOIN agents a ON a.id = fi.agent_id
    WHERE se.skill_id = ?
    ORDER BY fi.created_at DESC
    LIMIT 200
  `,
    )
    .all(skillId) as Array<{
    id: string;
    session_id: string;
    agent_id: string;
    category: string;
    text: string;
    created_at: number;
    agent_name: string;
  }>;

  const feedbackItems = feedbackItemRows.map((row) => {
    const meta = FEEDBACK_CATEGORIES.find((c) => c.value === row.category);
    return {
      id: row.id,
      sessionId: row.session_id,
      agentId: row.agent_id,
      agentName: row.agent_name,
      category: row.category,
      categoryLabel: meta?.label ?? row.category,
      categoryColor: meta?.color ?? '#8b949e',
      text: row.text,
      createdAt: new Date(row.created_at).toISOString(),
    };
  });

  const cycleRows = db
    .prepare(
      `
    SELECT * FROM skill_analysis_cycles
    WHERE skill_id = ?
    ORDER BY created_at DESC
  `,
    )
    .all(skillId) as Array<Record<string, unknown>>;

  // Executions by session — feedback count computed dynamically (session-level)
  const sessionExecRows = db
    .prepare(
      `
    SELECT se.session_id, se.timestamp, se.agent_id, se.duration_ms,
           COALESCE(a.description, NULL) as agent_name,
           (SELECT COUNT(*) FROM feedback_items fi
            WHERE fi.session_id = se.session_id) as live_feedback_count
    FROM skill_executions se
    LEFT JOIN agents a ON a.id = se.agent_id
    WHERE se.skill_id = ?
    ORDER BY se.timestamp DESC
    LIMIT 200
  `,
    )
    .all(skillId) as Array<Record<string, unknown>>;

  // Improvement cycles from sessions that executed this skill
  const improvementRows = db
    .prepare(
      `
    SELECT DISTINCT ic.id, ic.session_id, ic.cycle_number, ic.feedback_ids,
           ic.generated_prompt, ic.claude_response, ic.status,
           ic.created_at, ic.completed_at, ic.file_changes
    FROM improvement_cycles ic
    INNER JOIN skill_executions se ON ic.session_id = se.session_id
    WHERE se.skill_id = ?
    ORDER BY ic.created_at DESC
    LIMIT 100
  `,
    )
    .all(skillId) as Array<Record<string, unknown>>;

  const improvementCycles = improvementRows.map((row) => ({
    id: row.id as string,
    sessionId: row.session_id as string,
    cycleNumber: row.cycle_number as number,
    feedbackIds: JSON.parse((row.feedback_ids as string) || '[]') as string[],
    generatedPrompt: row.generated_prompt as string,
    claudeResponse: (row.claude_response as string) ?? null,
    status: row.status as string,
    createdAt: new Date(row.created_at as number).toISOString(),
    completedAt: row.completed_at
      ? new Date(row.completed_at as number).toISOString()
      : null,
    fileChanges: (row.file_changes as string) ?? null,
  }));

  // Collect feedback IDs referenced by improvement cycles that aren't already in feedbackItems
  const existingFbIds = new Set(feedbackItems.map((f) => f.id));
  const missingFbIds = [
    ...new Set(improvementCycles.flatMap((ic) => ic.feedbackIds)),
  ].filter((id) => !existingFbIds.has(id));

  if (missingFbIds.length > 0) {
    const placeholders = missingFbIds.map(() => '?').join(',');
    const extraFbRows = db
      .prepare(
        `
      SELECT fi.id, fi.session_id, fi.agent_id, fi.category, fi.text, fi.created_at,
             COALESCE(fi.agent_name, a.description, fi.agent_id) as agent_name
      FROM feedback_items fi
      LEFT JOIN agents a ON a.id = fi.agent_id
      WHERE fi.id IN (${placeholders})
    `,
      )
      .all(...missingFbIds) as Array<{
      id: string;
      session_id: string;
      agent_id: string;
      category: string;
      text: string;
      created_at: number;
      agent_name: string;
    }>;

    for (const row of extraFbRows) {
      const meta = FEEDBACK_CATEGORIES.find((c) => c.value === row.category);
      feedbackItems.push({
        id: row.id,
        sessionId: row.session_id,
        agentId: row.agent_id,
        agentName: row.agent_name,
        category: row.category,
        categoryLabel: meta?.label ?? row.category,
        categoryColor: meta?.color ?? '#8b949e',
        text: row.text,
        createdAt: new Date(row.created_at).toISOString(),
      });
    }
  }

  return {
    skill: skillSummary,
    recentExecutions,
    feedbackItems,
    feedbackByCategory,
    feedbackByAgent: fbAgentRows.map((r) => ({
      agentName: r.agent_name,
      count: r.count,
    })),
    analysisCycles: cycleRows.map(mapAnalysisCycleRow),
    improvementCycles,
    projectContextFiles: listProjectContextFiles(
      skillRow.project as string,
      sourceId,
    ),
    contextFiles: listContextFiles(skillId, sourceId),
    executionsBySession: sessionExecRows.map((row) => ({
      sessionId: row.session_id as string,
      timestamp: new Date(row.timestamp as number).toISOString(),
      agentId: row.agent_id as string,
      agentName: (row.agent_name as string) ?? null,
      durationMs: (row.duration_ms as number) ?? null,
      feedbackCount: (row.live_feedback_count as number) ?? 0,
    })),
  };
}

export function updateSkillConfig(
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
  sourceId?: string,
): Skill | null {
  const db = getDatabase(sourceId);
  const now = Date.now();

  const existing = db
    .prepare('SELECT * FROM skills WHERE id = ?')
    .get(skillId) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const fields: string[] = ['updated_at = ?'];
  const values: unknown[] = [now];

  if (updates.selfHealingEnabled !== undefined) {
    fields.push('self_healing_enabled = ?');
    values.push(updates.selfHealingEnabled ? 1 : 0);
  }
  if (updates.selfHealingMode !== undefined) {
    fields.push('self_healing_mode = ?');
    values.push(updates.selfHealingMode);
  }
  if (updates.selfHealingThreshold !== undefined) {
    fields.push('self_healing_threshold = ?');
    values.push(updates.selfHealingThreshold);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }

  values.push(skillId);
  db.prepare(`UPDATE skills SET ${fields.join(', ')} WHERE id = ?`).run(
    ...values,
  );

  const updated = db
    .prepare('SELECT * FROM skills WHERE id = ?')
    .get(skillId) as Record<string, unknown>;
  return mapSkillRow(updated);
}

export function checkSelfHealingThreshold(
  skillId: string,
  sourceId?: string,
): boolean {
  const db = getDatabase(sourceId);
  const skill = db
    .prepare(
      'SELECT self_healing_enabled, self_healing_threshold FROM skills WHERE id = ?',
    )
    .get(skillId) as
    | { self_healing_enabled: number; self_healing_threshold: number }
    | undefined;
  if (!skill || !skill.self_healing_enabled) return false;

  const lastCompleted = db
    .prepare(
      "SELECT MAX(completed_at) as t FROM skill_analysis_cycles WHERE skill_id = ? AND status IN ('completed','failed')",
    )
    .get(skillId) as { t: number | null };

  let countSince: number;
  if (lastCompleted?.t) {
    countSince = (
      db
        .prepare(
          'SELECT COUNT(*) as c FROM skill_executions WHERE skill_id = ? AND timestamp > ?',
        )
        .get(skillId, lastCompleted.t) as { c: number }
    ).c;
  } else {
    countSince = (
      db
        .prepare(
          'SELECT COUNT(*) as c FROM skill_executions WHERE skill_id = ?',
        )
        .get(skillId) as { c: number }
    ).c;
  }

  return countSince >= skill.self_healing_threshold;
}

/** One page of a skill's executions, newest first, with the total for paging. */
export function listSkillExecutions(
  skillId: string,
  { limit, offset }: { limit: number; offset: number },
  sourceId?: string,
): { executions: SkillExecution[]; total: number } {
  const db = getDatabase(sourceId);

  const totalRow = db
    .prepare(
      'SELECT COUNT(*) as count FROM skill_executions WHERE skill_id = ?',
    )
    .get(skillId) as { count: number };

  const rows = db
    .prepare(
      `
    SELECT se.*,
      a.description as agent_name,
      (SELECT COUNT(*) FROM feedback_items fi
       WHERE fi.session_id = se.session_id) as live_feedback_count
    FROM skill_executions se
    LEFT JOIN agents a ON a.id = se.agent_id
    WHERE se.skill_id = ?
    ORDER BY se.timestamp DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(skillId, limit, offset) as Array<Record<string, unknown>>;

  const executions = rows.map((row) => ({
    id: row.id as string,
    skillId: row.skill_id as string,
    sessionId: row.session_id as string,
    agentId: row.agent_id as string,
    agentName: (row.agent_name as string) ?? null,
    invocationId: row.invocation_id as string,
    timestamp: new Date(row.timestamp as number).toISOString(),
    durationMs: (row.duration_ms as number) ?? null,
    args: (row.args as string) ?? null,
    feedbackCount: (row.live_feedback_count as number) ?? 0,
  }));

  return { executions, total: totalRow.count };
}

/** Ids of the feedback left on agents that ran the skill; an analysis cycle records them. */
export function listSkillFeedbackIds(
  skillId: string,
  sourceId?: string,
): string[] {
  const rows = getDatabase(sourceId)
    .prepare(
      `
    SELECT fi.id FROM feedback_items fi
    INNER JOIN skill_executions se ON fi.session_id = se.session_id AND fi.agent_id = se.agent_id
    WHERE se.skill_id = ?
  `,
    )
    .all(skillId) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}
