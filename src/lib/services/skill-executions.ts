import crypto from 'crypto';
import { getDb, type Db } from '@/lib/db/client';
import { skillExecutions, skills } from '@/lib/db/schema/skills';
import { sourceIdFor } from '@/lib/db/source-id';
import { inBatches, stripNul, toEpochMs } from '@/lib/db/write-helpers';
import type { SkillInvocation } from '@/types/session';

// Indexes the skills a session invoked as it is ingested. The skills feature reads these
// rows (features/skills/server/skill-registry.ts); ingestion lives here so lib/ never
// imports a feature.

/**
 * A skill's id. Every data source keeps its own skills (as it did with one
 * SQLite file per source), so the same project and name in two sources are
 * two skills.
 */
export function computeSkillId(
  sourceId: string,
  project: string,
  name: string,
): string {
  return crypto
    .createHash('sha256')
    .update(`${sourceId}:${project}:${name}`)
    .digest('hex')
    .slice(0, 16);
}

export function normalizeSkillName(name: string): string {
  return name.toLowerCase().replace(/_/g, '-').trim();
}

/**
 * Records the skills and executions of a session's agents. Pass `db` to
 * write inside a transaction the caller already holds; otherwise the writes
 * get a transaction of their own.
 */
export async function registerSkillExecutions(
  sessionId: string,
  project: string,
  agents: Array<{ id: string; skillInvocations: SkillInvocation[] }>,
  sourceId?: string,
  db?: Db,
): Promise<void> {
  const now = Date.now();
  const source = sourceIdFor(sourceId);

  const skillRows = new Map<string, typeof skills.$inferInsert>();
  const executionRows: (typeof skillExecutions.$inferInsert)[] = [];

  for (const agent of agents) {
    for (const inv of agent.skillInvocations ?? []) {
      const skillName = stripNul(normalizeSkillName(inv.skill));
      const skillId = computeSkillId(source, project, skillName);
      skillRows.set(skillId, {
        id: skillId,
        sourceId: source,
        project,
        name: skillName,
        createdAt: now,
        updatedAt: now,
      });
      executionRows.push({
        id: crypto
          .createHash('sha256')
          .update(`${skillId}:${sessionId}:${inv.id}`)
          .digest('hex')
          .slice(0, 16),
        skillId,
        sessionId,
        agentId: agent.id,
        invocationId: inv.id,
        timestamp: toEpochMs(inv.startTime) ?? now,
        durationMs: inv.durationMs ?? null,
        args: stripNul(inv.args ?? null),
      });
    }
  }
  if (executionRows.length === 0) return;

  const write = async (tx: Db) => {
    // A skill seen again only refreshes updated_at.
    for (const batch of inBatches([...skillRows.values()])) {
      await tx
        .insert(skills)
        .values(batch)
        .onConflictDoUpdate({ target: skills.id, set: { updatedAt: now } });
    }
    // An execution already recorded keeps its first row.
    for (const batch of inBatches(executionRows)) {
      await tx.insert(skillExecutions).values(batch).onConflictDoNothing();
    }
  };
  if (db) await write(db);
  else await getDb().transaction(write);
}
