import fs from 'fs';
import path from 'path';
import { getDatabase } from '@/lib/db/database';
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
import type { SkillInvocation } from '@/types/session';
import type { Skill } from '@/types/skills';

// Finds the skills sessions ran: re-indexes sessions that call skills and reads each
// skill's SKILL.md description.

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

function enrichSkillDescriptions(sourceId?: string): void {
  const db = getDatabase(sourceId);
  const projectsDir = getClaudeProjectsDir(sourceId);
  const projectDirs = listProjectDirs(sourceId);

  const updateDesc = db.prepare(
    'UPDATE skills SET description = ? WHERE id = ? AND description IS NULL',
  );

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
        const skillId = computeSkillId(project, skillName);
        updateDesc.run(meta.description, skillId);
      }
    } catch {
      /* non-fatal */
    }
  }
}

export async function syncSkillRegistry(sourceId?: string): Promise<number> {
  const db = getDatabase(sourceId);

  // Step 1: Force re-index sessions that may have skills but were indexed before v5.
  const allDiscovered = discoverSessions(sourceId);

  const sessionsToIndex: string[] = [];
  for (const discovered of allDiscovered) {
    try {
      const content = fs.readFileSync(discovered.filePath, 'utf8');
      const hasSkillToolUse =
        content.includes('"name":"Skill"') ||
        content.includes('"name": "Skill"');
      const hasInvokedSkills = content.includes('"invoked_skills"');
      const hasAttributionSkill = content.includes('"attributionSkill"');
      if (!hasSkillToolUse && !hasInvokedSkills && !hasAttributionSkill)
        continue;

      const cached = db
        .prepare('SELECT id FROM conversations WHERE id = ?')
        .get(discovered.id) as { id: string } | undefined;
      if (!cached) {
        sessionsToIndex.push(discovered.id);
        continue;
      }

      const hasSkillData = db
        .prepare(
          "SELECT 1 FROM agents WHERE session_id = ? AND skill_invocations IS NOT NULL AND skill_invocations != '[]' LIMIT 1",
        )
        .get(discovered.id);

      if (!hasSkillData || hasInvokedSkills || hasAttributionSkill) {
        sessionsToIndex.push(discovered.id);
      }
    } catch {
      /* file not readable — skip */
    }
  }

  // Re-index each stale session atomically (its own savepoint) so a failure on one
  // session — e.g. an FK constraint from a table this cleanup doesn't know about —
  // rolls back just that session's partial deletes instead of corrupting it, and
  // doesn't abort re-indexing the rest.
  const reindexSession = db.transaction((sessionId: string) => {
    db.prepare('DELETE FROM skill_executions WHERE session_id = ?').run(
      sessionId,
    );
    db.prepare(
      'DELETE FROM execution_analysis_cycles WHERE session_id = ?',
    ).run(sessionId);
    db.prepare('DELETE FROM agents WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM artifacts WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM timeline_events WHERE session_id = ?').run(
      sessionId,
    );
    db.prepare('DELETE FROM conversations WHERE id = ?').run(sessionId);
  });

  for (const sessionId of sessionsToIndex) {
    try {
      reindexSession(sessionId);
      await forceReindex(sessionId, sourceId);
    } catch (err) {
      console.error(`Failed to re-index session ${sessionId}:`, err);
    }
  }

  // Steps 1.5–6 rebuild the skill registry from scratch (normalize project names,
  // wipe + re-derive skill_executions, migrate analysis cycles, prune orphans).
  // Wrapped in one transaction — skill_executions is deleted wholesale in Step 2,
  // so any failure before Step 6 completes must roll back the whole rebuild rather
  // than leaving it wiped/half-rebuilt.
  const registrations: Array<Parameters<typeof registerSkillExecutions>> = [];
  const rebuildRegistry = db.transaction(() => {
    // Step 1.5: Normalize conversations.project for a whole .claude/projects directory
    // at once, including sessions whose source .jsonl has since been pruned from disk
    // (discoverSessions() can't see those — Claude Code retires old transcripts — but
    // their `file_path` was captured at ingestion time, so the directory they came from
    // is still known). Historical sessions may have been indexed with different
    // display-name logic (e.g. decoded path "ZER/app" vs current cwd-resolved
    // "Zeroni Product/ZER-app"); without this, pruned sessions stay stuck under
    // whichever lossy decode was live when they were first ingested, forever splitting
    // one real project into several skill/project buckets.
    const updateConvProject = db.prepare(
      'UPDATE conversations SET project = ? WHERE id = ?',
    );
    const dirSlugOf = (filePath: string) =>
      path.basename(path.dirname(filePath));

    const canonicalByDirSlug = new Map<string, string>();
    for (const d of allDiscovered) {
      const slug = dirSlugOf(d.filePath);
      if (!canonicalByDirSlug.has(slug)) {
        canonicalByDirSlug.set(slug, d.projectDisplayName || d.projectPath);
      }
    }

    const allConvRows = db
      .prepare('SELECT id, project, file_path FROM conversations')
      .all() as Array<{ id: string; project: string; file_path: string }>;
    for (const row of allConvRows) {
      const slug = dirSlugOf(row.file_path);
      // No currently-discoverable session shares this directory (it was fully pruned) —
      // best-effort decode of the directory slug itself, same as before this fix existed.
      const canonical =
        canonicalByDirSlug.get(slug) ?? getProjectDisplayName(slug);
      if (canonical && canonical !== row.project) {
        updateConvProject.run(canonical, row.id);
      }
    }

    // Step 2: Clear ALL skill_executions for a clean rebuild.
    db.exec('DELETE FROM skill_executions');

    // Step 3: Register execution data from ALL agents (fresh, consistent project names)
    const agentRows = db
      .prepare(
        `
      SELECT id, session_id, skill_invocations FROM agents
      WHERE skill_invocations IS NOT NULL AND skill_invocations != '[]'
    `,
      )
      .all() as Array<{
      id: string;
      session_id: string;
      skill_invocations: string;
    }>;

    const sessionProjects = new Map<string, string>();
    const convRows = db
      .prepare('SELECT id, project FROM conversations')
      .all() as Array<{ id: string; project: string }>;
    for (const c of convRows) {
      sessionProjects.set(c.id, c.project);
    }

    let execCount = 0;
    for (const row of agentRows) {
      const project = sessionProjects.get(row.session_id);
      if (!project) continue;

      const invocations: SkillInvocation[] = JSON.parse(row.skill_invocations);
      if (invocations.length === 0) continue;

      registrations.push([
        row.session_id,
        project,
        [{ id: row.id, skillInvocations: invocations }],
        sourceId,
      ]);
      execCount += invocations.length;
    }

    // Step 4: Migrate analysis cycles from orphaned skill entries to their active replacements.
    // Orphaned entries exist when the skill was re-registered under a corrected project name
    // (new ID), leaving the old entry with cycles but no executions.
    const orphanedWithCycles = db
      .prepare(
        `
      SELECT DISTINCT sac.skill_id AS old_id, s.name
      FROM skill_analysis_cycles sac
      INNER JOIN skills s ON s.id = sac.skill_id
      WHERE s.id NOT IN (SELECT DISTINCT skill_id FROM skill_executions)
    `,
      )
      .all() as Array<{ old_id: string; name: string }>;

    for (const orphan of orphanedWithCycles) {
      const replacement = db
        .prepare(
          `
        SELECT s.id FROM skills s
        INNER JOIN skill_executions se ON se.skill_id = s.id
        WHERE s.name = ?
        GROUP BY s.id
        ORDER BY COUNT(se.id) DESC
        LIMIT 1
      `,
        )
        .get(orphan.name) as { id: string } | undefined;

      if (replacement) {
        db.prepare(
          'UPDATE skill_analysis_cycles SET skill_id = ? WHERE skill_id = ?',
        ).run(replacement.id, orphan.old_id);
      }
    }

    // Step 6: Remove skills with no executions AND no analysis cycles
    db.prepare(
      `
      DELETE FROM skills
      WHERE id NOT IN (SELECT DISTINCT skill_id FROM skill_executions)
        AND id NOT IN (SELECT DISTINCT skill_id FROM skill_analysis_cycles)
    `,
    ).run();

    return execCount;
  });

  const execCount = rebuildRegistry();
  for (const args of registrations) {
    await registerSkillExecutions(...args);
  }

  // Step 5: Enrich descriptions from SKILL.md files on disk — pure enrichment
  // (UPDATE ... WHERE description IS NULL), safe to run outside the rebuild
  // transaction and after skill ids have settled.
  enrichSkillDescriptions(sourceId);

  return execCount;
}

export async function autoRegisterFromSessions(
  sourceId?: string,
): Promise<void> {
  const db = getDatabase(sourceId);

  const agentRows = db
    .prepare(
      `
    SELECT a.id, a.session_id, a.skill_invocations, c.project
    FROM agents a
    INNER JOIN conversations c ON c.id = a.session_id
    WHERE a.skill_invocations IS NOT NULL AND a.skill_invocations != '[]'
      AND a.id NOT IN (SELECT DISTINCT agent_id FROM skill_executions)
  `,
    )
    .all() as Array<{
    id: string;
    session_id: string;
    skill_invocations: string;
    project: string;
  }>;

  for (const row of agentRows) {
    const invocations: SkillInvocation[] = JSON.parse(row.skill_invocations);
    if (invocations.length === 0) continue;
    await registerSkillExecutions(
      row.session_id,
      row.project,
      [{ id: row.id, skillInvocations: invocations }],
      sourceId,
    );
  }

  if (agentRows.length > 0) {
    enrichSkillDescriptions(sourceId);
  }
}
