import crypto from 'crypto';
import { getDatabase } from '@/lib/db/database';
import type { SkillInvocation } from '@/types/session';

// Indexes the skills a session invoked as it is ingested. The skills feature reads these
// rows (features/skills/server/skill-registry.ts); ingestion lives here so lib/ never
// imports a feature.

export function computeSkillId(project: string, name: string): string {
  return crypto
    .createHash('sha256')
    .update(`${project}:${name}`)
    .digest('hex')
    .slice(0, 16);
}

export function normalizeSkillName(name: string): string {
  return name.toLowerCase().replace(/_/g, '-').trim();
}

export function registerSkillExecutions(
  sessionId: string,
  project: string,
  agents: Array<{ id: string; skillInvocations: SkillInvocation[] }>,
  sourceId?: string,
): void {
  const db = getDatabase(sourceId);
  const now = Date.now();

  const upsertSkill = db.prepare(`
    INSERT INTO skills (id, project, name, description, version, self_healing_enabled, self_healing_mode, self_healing_threshold, executions_since_last_cycle, created_at, updated_at)
    VALUES (?, ?, ?, NULL, 1, 0, 'analysis_only', 5, 0, ?, ?)
    ON CONFLICT(project, name) DO UPDATE SET updated_at = excluded.updated_at
  `);

  const insertExecution = db.prepare(`
    INSERT OR IGNORE INTO skill_executions (id, skill_id, session_id, agent_id, invocation_id, timestamp, duration_ms, args, feedback_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);

  const register = db.transaction(() => {
    for (const agent of agents) {
      if (!agent.skillInvocations || agent.skillInvocations.length === 0)
        continue;

      for (const inv of agent.skillInvocations) {
        const skillName = normalizeSkillName(inv.skill);
        const skillId = computeSkillId(project, skillName);
        const execId = crypto
          .createHash('sha256')
          .update(`${skillId}:${sessionId}:${inv.id}`)
          .digest('hex')
          .slice(0, 16);

        upsertSkill.run(skillId, project, skillName, now, now);
        const ts = inv.startTime ? new Date(inv.startTime).getTime() : now;
        insertExecution.run(
          execId,
          skillId,
          sessionId,
          agent.id,
          inv.id,
          ts,
          inv.durationMs ?? null,
          inv.args ?? null,
        );
      }
    }
  });

  register();
}
