import path from 'path';
import fs from 'fs';
import { getDatabase } from '@/lib/db/database';
import {
  getClaudeProjectsDir,
  listProjectDirs,
  getProjectDisplayName,
  relativeToHome,
} from '@/lib/parser/jsonl-parser';
import { readCwdFromJsonl } from '@/lib/parser/session-cwd';
import { findExternalSkillDirsForSessions } from '@/lib/services/external-dirs';

// Finds a skill's project folder and its SKILL.md, including skills installed outside it.

// `projectDisplayName` here is `skill.project`, which session-ingester sets to
// `realCwd ? relativeToHome(realCwd) : getProjectDisplayName(dirName)` (see
// discoverSessions) — a real cwd, when one was found in the session's JSONL,
// wins over the lossy dash-decoded directory name. Matching must replicate
// that same precedence per directory, not just `getProjectDisplayName`, or a
// project whose sessions do carry a real cwd (the common case) never matches
// and this always falls through to null.
export function resolveSkillProjectCwd(
  projectDisplayName: string,
  sourceId?: string,
): string | null {
  try {
    const projectsDir = getClaudeProjectsDir(sourceId);
    const projectDirs = listProjectDirs(sourceId);

    for (const dirName of projectDirs) {
      const metaDir = path.join(projectsDir, dirName);
      const files = fs
        .readdirSync(metaDir)
        .filter((f: string) => f.endsWith('.jsonl') && !f.includes('subagent'));

      let cwd: string | null = null;
      for (const file of files) {
        cwd = readCwdFromJsonl(path.join(metaDir, file));
        if (cwd) break;
      }

      const displayName = cwd
        ? relativeToHome(cwd)
        : getProjectDisplayName(dirName);
      if (displayName !== projectDisplayName) continue;
      if (cwd) return cwd;
    }
  } catch {
    /* non-fatal */
  }
  return null;
}

// A skill's definition file can live in a different project directory than
// the ones its executions ran in (e.g. a shared skills/agents repo added via
// `claude --add-dir`). Since analysis and fix application spawn a fresh `-p`
// process with no memory of that grant, rediscover the external directories
// from the JSONL of every session that has executed this skill and pass them
// back via `--add-dir` — otherwise Edit/Write on the real definition file is
// blocked by Claude Code's workspace boundary regardless of hook approval.
export function resolveExternalSkillDirs(
  skillId: string,
  cwd: string,
  sourceId?: string,
): string[] {
  try {
    const db = getDatabase(sourceId);
    const sessionIds = db
      .prepare(
        'SELECT DISTINCT session_id FROM skill_executions WHERE skill_id = ?',
      )
      .all(skillId) as Array<{ session_id: string }>;

    const jsonlPaths: string[] = [];
    for (const { session_id } of sessionIds) {
      const conv = db
        .prepare('SELECT file_path FROM conversations WHERE id = ?')
        .get(session_id) as { file_path: string } | undefined;
      if (conv?.file_path) jsonlPaths.push(conv.file_path);
    }

    return findExternalSkillDirsForSessions(jsonlPaths, cwd);
  } catch {
    return [];
  }
}

export interface ResolvedSkillDefinition {
  /** Absolute path to SKILL.md/skill.md, or null if not found in any searched dir. */
  path: string | null;
  /** `.claude/skills` dirs actually checked — surfaced so a failed resolution
   *  can still point the model at a bounded set of places to look, instead
   *  of leaving it to search from scratch. */
  searchedDirs: string[];
}

// Resolving the definition file path here — instead of having the spawned
// agent search for it — was added after an analysis run spent its entire
// timeout on `find`/`grep` across this app's own database and source code
// (and even an unrelated repo's git history) trying to locate its own skill
// file. Only meaningful for native paths: a WSL cwd is a Linux path this
// Windows-side process can't `fs.existsSync`, so callers should pass
// `skillCwd: null` (skip resolution) when the skill's source is WSL.
export function resolveSkillDefinitionPath(
  skillName: string,
  skillCwd: string | null,
  externalDirs: string[],
): ResolvedSkillDefinition {
  const skillsDirs: string[] = [];
  if (skillCwd) skillsDirs.push(path.join(skillCwd, '.claude', 'skills'));
  for (const dir of externalDirs) {
    if (path.basename(dir).toLowerCase() === 'skills') skillsDirs.push(dir);
  }

  for (const dir of skillsDirs) {
    const candidates = [
      path.join(dir, skillName, 'SKILL.md'),
      path.join(dir, skillName, 'skill.md'),
      path.join(dir, `${skillName}.md`),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate))
          return { path: candidate, searchedDirs: skillsDirs };
      } catch {
        /* non-fatal */
      }
    }
  }
  return { path: null, searchedDirs: skillsDirs };
}
