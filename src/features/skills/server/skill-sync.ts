import fs from 'fs';
import path from 'path';
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  notInArray,
  sql,
} from 'drizzle-orm';
import { getDb, type Db } from '@/lib/db/client';
import { agents, conversations } from '@/lib/db/schema/sessions';
import {
  skillAnalysisCycles,
  skillContextFiles,
  skillExecutions,
  skills,
} from '@/lib/db/schema/skills';
import { sourceIdFor } from '@/lib/db/source-id';
import { stripNul } from '@/lib/db/write-helpers';
import {
  getClaudeProjectsDir,
  listProjectDirs,
  getProjectDisplayName,
} from '@/lib/parser/jsonl-parser';
import { readCwdFromJsonl } from '@/lib/parser/session-cwd';
import {
  computeSkillId,
  normalizeSkillName,
  registerSkillExecutions,
} from '@/lib/services/skill-executions';
import {
  discoverSessions,
  forceReindex,
} from '@/lib/services/session-ingester';
import { singleFlight } from '@/lib/services/single-flight';
import type { SkillInvocation } from '@/types/session';

// Finds the skills sessions ran: re-indexes sessions that call skills and reads each
// skill's SKILL.md description. Each data source has its own skills. A sync
// works on the signed-in user's sessions only, and leaves other users'
// executions and cycles alone (ADR-0009).

function resolveProjectCwd(projectDir: string): string | null {
  try {
    const files = fs
      .readdirSync(projectDir)
      .filter((f) => f.endsWith('.jsonl') && !f.includes('subagent'));
    for (const file of files) {
      const fp = path.join(projectDir, file);
      const cwd = readCwdFromJsonl(fp);
      if (cwd) return cwd;
    }
  } catch {
    /* non-fatal */
  }
  return null;
}

function parseSkillFrontmatter(content: string): {
  name?: string;
  description?: string;
} {
  const fmMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!fmMatch) return {};
  const fm = fmMatch[1];
  const name = fm.match(/^name:\s*(.+)$/m)?.[1]?.trim();
  const description = fm.match(/^description:\s*(.+)$/m)?.[1]?.trim();
  return { name, description };
}

async function enrichSkillDescriptions(sourceId?: string): Promise<void> {
  const db = getDb();
  const source = sourceIdFor(sourceId);
  const projectsDir = getClaudeProjectsDir(sourceId);
  const projectDirs = listProjectDirs(sourceId);

  for (const dirName of projectDirs) {
    const projectDir = path.join(projectsDir, dirName);
    const project = getProjectDisplayName(dirName);
    const cwd = resolveProjectCwd(projectDir);
    if (!cwd) continue;

    const skillsDir = path.join(cwd, '.claude', 'skills');
    if (!fs.existsSync(skillsDir)) continue;

    try {
      const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillFile = ['SKILL.md', 'skill.md']
          .map((f) => path.join(skillsDir, entry.name, f))
          .find((f) => fs.existsSync(f));
        if (!skillFile) continue;

        const content = fs.readFileSync(skillFile, 'utf8');
        const meta = parseSkillFrontmatter(content);
        if (!meta.description) continue;

        const skillName = normalizeSkillName(meta.name || entry.name);
        await db
          .update(skills)
          .set({ description: stripNul(meta.description) })
          .where(
            and(
              eq(skills.id, computeSkillId(source, project, skillName)),
              isNull(skills.description),
            ),
          );
      }
    } catch {
      /* non-fatal */
    }
  }
}

/** Agents that recorded skill invocations. */
const hasSkillInvocations = and(
  isNotNull(agents.skillInvocations),
  ne(agents.skillInvocations, sql`'[]'::jsonb`),
);

/** The source's skills, as a subquery. */
function skillIdsOf(db: Db, source: string) {
  return db
    .select({ id: skills.id })
    .from(skills)
    .where(eq(skills.sourceId, source));
}

/** The user's sessions in the source, as a subquery. */
function sessionIdsOf(db: Db, userId: string, source: string) {
  return db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(eq(conversations.userId, userId), eq(conversations.sourceId, source)),
    );
}

/**
 * Serialises the writers of one source's skill registry (a full sync and the
 * registration listSkills does) across requests and processes.
 */
async function lockRegistry(tx: Db, source: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`skill-registry:${source}`}))`,
  );
}

/**
 * Rebuilds the skill registry from the user's sessions in a source and
 * returns the number of executions found. Sessions nobody has indexed yet
 * become the user's. Only the rebuildable index is replaced (agents,
 * artifacts, timeline, message text and skill executions); analysis cycles,
 * context documents and feedback are kept.
 */
export function syncSkillRegistry(
  userId: string,
  sourceId?: string,
): Promise<number> {
  const source = sourceIdFor(sourceId);
  return singleFlight(`skill-sync:${userId}:${source}`, () =>
    runSkillSync(userId, source, sourceId),
  );
}

async function runSkillSync(
  userId: string,
  source: string,
  sourceId: string | undefined,
): Promise<number> {
  const db = getDb();

  // Step 1: Re-index the sessions that call skills but are not indexed yet, or
  // were indexed without their skill data.
  const allDiscovered = discoverSessions(sourceId);

  const sessionsToIndex: string[] = [];
  for (const discovered of allDiscovered) {
    let content: string;
    try {
      content = fs.readFileSync(discovered.filePath, 'utf8');
    } catch {
      continue; // file not readable — skip
    }
    const hasSkillToolUse =
      content.includes('"name":"Skill"') || content.includes('"name": "Skill"');
    const hasInvokedSkills = content.includes('"invoked_skills"');
    const hasAttributionSkill = content.includes('"attributionSkill"');
    if (!hasSkillToolUse && !hasInvokedSkills && !hasAttributionSkill) continue;

    const [cached] = await db
      .select({ id: conversations.id, userId: conversations.userId })
      .from(conversations)
      .where(
        and(
          eq(conversations.id, discovered.id),
          eq(conversations.sourceId, source),
        ),
      );
    // Another user's session is theirs to sync.
    if (cached && cached.userId !== userId) continue;
    if (!cached) {
      sessionsToIndex.push(discovered.id);
      continue;
    }

    const [hasSkillData] = await db
      .select({ id: agents.id })
      .from(agents)
      .where(and(eq(agents.sessionId, discovered.id), hasSkillInvocations))
      .limit(1);

    if (!hasSkillData || hasInvokedSkills || hasAttributionSkill) {
      sessionsToIndex.push(discovered.id);
    }
  }

  // forceReindex replaces the session's agents, artifacts, timeline and
  // message text in one transaction and keeps its conversations row, so the
  // analysis cycles that point at it survive. Its skill executions are
  // rebuilt below.
  for (const sessionId of sessionsToIndex) {
    try {
      await forceReindex(userId, sessionId, sourceId);
    } catch (err) {
      console.error(`Failed to re-index session ${sessionId}:`, err);
    }
  }

  // Steps 1.5–6 rebuild the source's skill registry (normalize project names,
  // wipe and re-derive skill_executions, move analysis cycles, prune orphans)
  // in one transaction, so a failure leaves the old registry in place.
  const execCount = await db.transaction(async (tx) => {
    await lockRegistry(tx, source);

    // Step 1.5: Normalize conversations.project for a whole .claude/projects directory
    // at once, including sessions whose source .jsonl has since been pruned from disk
    // (discoverSessions() can't see those — Claude Code retires old transcripts — but
    // their `file_path` was captured at ingestion time, so the directory they came from
    // is still known). Historical sessions may have been indexed with different
    // display-name logic (e.g. decoded path "ZER/app" vs current cwd-resolved
    // "Zeroni Product/ZER-app"); without this, pruned sessions stay stuck under
    // whichever lossy decode was live when they were first ingested, forever splitting
    // one real project into several skill/project buckets.
    const dirSlugOf = (filePath: string) =>
      path.basename(path.dirname(filePath));

    const canonicalByDirSlug = new Map<string, string>();
    for (const d of allDiscovered) {
      const slug = dirSlugOf(d.filePath);
      if (!canonicalByDirSlug.has(slug)) {
        canonicalByDirSlug.set(slug, d.projectDisplayName || d.projectPath);
      }
    }

    const convRows = await tx
      .select({
        id: conversations.id,
        project: conversations.project,
        filePath: conversations.filePath,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.userId, userId),
          eq(conversations.sourceId, source),
        ),
      );
    const sessionProjects = new Map<string, string>();
    for (const row of convRows) {
      const slug = dirSlugOf(row.filePath);
      // No currently-discoverable session shares this directory (it was fully pruned) —
      // best-effort decode of the directory slug itself, same as before this fix existed.
      const canonical =
        canonicalByDirSlug.get(slug) ?? getProjectDisplayName(slug);
      if (canonical && canonical !== row.project) {
        await tx
          .update(conversations)
          .set({ project: canonical })
          .where(eq(conversations.id, row.id));
        sessionProjects.set(row.id, canonical);
      } else {
        sessionProjects.set(row.id, row.project);
      }
    }

    // Step 2: Clear the executions of the user's sessions in the source for
    // a clean rebuild.
    await tx
      .delete(skillExecutions)
      .where(
        and(
          inArray(skillExecutions.skillId, skillIdsOf(tx, source)),
          inArray(skillExecutions.sessionId, sessionIdsOf(tx, userId, source)),
        ),
      );

    // Step 3: Register execution data from all of the user's agents in the
    // source (fresh, consistent project names).
    const agentRows = await tx
      .select({
        id: agents.id,
        sessionId: agents.sessionId,
        skillInvocations: agents.skillInvocations,
      })
      .from(agents)
      .innerJoin(conversations, eq(conversations.id, agents.sessionId))
      .where(
        and(
          eq(conversations.userId, userId),
          eq(conversations.sourceId, source),
          hasSkillInvocations,
        ),
      );

    const bySession = new Map<
      string,
      Array<{ id: string; skillInvocations: SkillInvocation[] }>
    >();
    for (const row of agentRows) {
      const invocations = (row.skillInvocations as SkillInvocation[]) ?? [];
      if (invocations.length === 0) continue;
      const list = bySession.get(row.sessionId) ?? [];
      list.push({ id: row.id, skillInvocations: invocations });
      bySession.set(row.sessionId, list);
    }
    let registered = 0;
    for (const [sessionId, sessionAgents] of bySession) {
      const project = sessionProjects.get(sessionId);
      if (!project) continue;
      for (const agent of sessionAgents) {
        registered += agent.skillInvocations.length;
      }
      await registerSkillExecutions(
        sessionId,
        project,
        sessionAgents,
        sourceId,
        tx,
      );
    }

    // Step 4: Migrate the user's analysis cycles from orphaned skill entries to their active
    // replacements. Orphaned entries exist when the skill was re-registered under a corrected
    // project name (new ID), leaving the old entry with cycles but no executions.
    const executed = tx
      .selectDistinct({ id: skillExecutions.skillId })
      .from(skillExecutions);
    const orphanedWithCycles = await tx
      .selectDistinct({ oldId: skillAnalysisCycles.skillId, name: skills.name })
      .from(skillAnalysisCycles)
      .innerJoin(skills, eq(skills.id, skillAnalysisCycles.skillId))
      .where(
        and(
          eq(skillAnalysisCycles.userId, userId),
          eq(skills.sourceId, source),
          notInArray(skills.id, executed),
        ),
      );

    for (const orphan of orphanedWithCycles) {
      const [replacement] = await tx
        .select({ id: skills.id })
        .from(skills)
        .innerJoin(skillExecutions, eq(skillExecutions.skillId, skills.id))
        .where(and(eq(skills.sourceId, source), eq(skills.name, orphan.name)))
        .groupBy(skills.id)
        .orderBy(desc(count(skillExecutions.id)))
        .limit(1);

      if (replacement) {
        await tx
          .update(skillAnalysisCycles)
          .set({ skillId: replacement.id })
          .where(
            and(
              eq(skillAnalysisCycles.skillId, orphan.oldId),
              eq(skillAnalysisCycles.userId, userId),
            ),
          );
      }
    }

    // Step 6: Remove the source's skills that nothing refers to any more: no
    // executions, analysis cycles or context documents.
    await tx
      .delete(skills)
      .where(
        and(
          eq(skills.sourceId, source),
          notExists(
            tx
              .select({ id: skillExecutions.id })
              .from(skillExecutions)
              .where(eq(skillExecutions.skillId, skills.id)),
          ),
          notExists(
            tx
              .select({ id: skillAnalysisCycles.id })
              .from(skillAnalysisCycles)
              .where(eq(skillAnalysisCycles.skillId, skills.id)),
          ),
          notExists(
            tx
              .select({ id: skillContextFiles.id })
              .from(skillContextFiles)
              .where(eq(skillContextFiles.skillId, skills.id)),
          ),
        ),
      );

    return registered;
  });

  // Step 5: Enrich descriptions from SKILL.md files on disk — pure enrichment
  // (UPDATE ... WHERE description IS NULL), safe to run outside the rebuild
  // transaction and after skill ids have settled.
  await enrichSkillDescriptions(sourceId);

  return execCount;
}

/**
 * Registers the skill executions of the user's agents indexed since the last
 * sync. The skills list calls this on every load, so concurrent calls share
 * one run.
 */
export function autoRegisterFromSessions(
  userId: string,
  sourceId?: string,
): Promise<void> {
  const source = sourceIdFor(sourceId);
  return singleFlight(`skill-auto-register:${userId}:${source}`, () =>
    runAutoRegister(userId, source, sourceId),
  );
}

async function runAutoRegister(
  userId: string,
  source: string,
  sourceId: string | undefined,
): Promise<void> {
  const db = getDb();

  const agentRows = await db
    .select({
      id: agents.id,
      sessionId: agents.sessionId,
      skillInvocations: agents.skillInvocations,
      project: conversations.project,
    })
    .from(agents)
    .innerJoin(conversations, eq(conversations.id, agents.sessionId))
    .where(
      and(
        eq(conversations.userId, userId),
        eq(conversations.sourceId, source),
        hasSkillInvocations,
        notExists(
          db
            .select({ id: skillExecutions.id })
            .from(skillExecutions)
            .where(eq(skillExecutions.agentId, agents.id)),
        ),
      ),
    );
  if (agentRows.length === 0) return;

  await db.transaction(async (tx) => {
    await lockRegistry(tx, source);
    for (const row of agentRows) {
      const invocations = (row.skillInvocations as SkillInvocation[]) ?? [];
      if (invocations.length === 0) continue;
      await registerSkillExecutions(
        row.sessionId,
        row.project,
        [{ id: row.id, skillInvocations: invocations }],
        sourceId,
        tx,
      );
    }
  });

  await enrichSkillDescriptions(sourceId);
}
