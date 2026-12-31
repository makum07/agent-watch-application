import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { and, asc, desc, eq, inArray, max, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { executionAnalysisCycles } from '@/lib/db/schema/analysis';
import {
  feedbackItems as feedbackItemsTable,
  improvementCycles as improvementCyclesTable,
} from '@/lib/db/schema/feedback';
import {
  agents as agentsTable,
  artifacts as artifactsTable,
} from '@/lib/db/schema/sessions';
import { ownsSession } from '@/lib/db/ownership';
import { stripNul } from '@/lib/db/write-helpers';
import { getSessionFilePath } from '@/lib/services/session-ingester';
import { computeExecutionFacts } from '@/lib/services/execution-facts';
import {
  parseJsonlFile,
  resolveToolCalls,
  decodeProjectPath,
} from '@/lib/parser/jsonl-parser';
import { readCwdFromJsonl } from '@/lib/parser/session-cwd';
import { getWslDistro } from '@/lib/sources';
import type { PromptToolCall } from './analysis-prompt';
import type {
  ExecutionAnalysisCycle,
  ExecutionEnhancementOpportunity,
  ExecutionFinding,
  ExecutionOutcomeFinding,
} from '@/types/analytics';
import type { StreamEntry } from '@/types/feedback';

type CycleRow = typeof executionAnalysisCycles.$inferSelect;

export function mapCycle(row: CycleRow): ExecutionAnalysisCycle {
  return {
    id: row.id,
    sessionId: row.sessionId,
    cycleNumber: row.cycleNumber,
    analysisPrompt: row.analysisPrompt,
    analysisResponse: row.analysisResponse,
    executionFindings:
      (row.executionFindings as ExecutionFinding[] | null) ?? null,
    outcomeFindings:
      (row.outcomeFindings as ExecutionOutcomeFinding[] | null) ?? null,
    enhancementOpportunities:
      (row.enhancementOpportunities as
        ExecutionEnhancementOpportunity[] | null) ?? null,
    status: row.status as ExecutionAnalysisCycle['status'],
    streamEntries: (row.streamEntries as StreamEntry[] | null) ?? null,
    model: row.model || null,
    cliSessionId: row.cliSessionId || null,
    createdAt: new Date(row.createdAt).toISOString(),
    completedAt: row.completedAt
      ? new Date(row.completedAt).toISOString()
      : null,
  };
}

/** The condition "this cycle is `userId`'s, on this session". */
function ownCycles(userId: string, sessionId: string) {
  return and(
    eq(executionAnalysisCycles.userId, userId),
    eq(executionAnalysisCycles.sessionId, sessionId),
  );
}

function inSession(userId: string, sessionId: string, cycleId: string) {
  return and(
    eq(executionAnalysisCycles.id, cycleId),
    ownCycles(userId, sessionId),
  );
}

/** The user's analysis cycles of a session, newest first. */
export async function listAnalysisCycles(
  userId: string,
  sessionId: string,
): Promise<ExecutionAnalysisCycle[]> {
  const rows = await getDb()
    .select()
    .from(executionAnalysisCycles)
    .where(ownCycles(userId, sessionId))
    .orderBy(desc(executionAnalysisCycles.createdAt));
  return rows.map(mapCycle);
}

/**
 * Records a new cycle in the 'analyzing' state, numbered after the session's
 * last one. A per-session lock around the number and the insert keeps two
 * analyses started at once from sharing a number. Returns null when the
 * session is not `userId`'s.
 */
export async function createAnalysisCycle(
  userId: string,
  sessionId: string,
  prompt: string,
): Promise<ExecutionAnalysisCycle | null> {
  if (!(await ownsSession(userId, sessionId))) return null;
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`analysis-cycle:${sessionId}`}))`,
    );
    const [last] = await tx
      .select({ n: max(executionAnalysisCycles.cycleNumber) })
      .from(executionAnalysisCycles)
      .where(ownCycles(userId, sessionId));
    const [row] = await tx
      .insert(executionAnalysisCycles)
      .values({
        id: randomUUID(),
        userId,
        sessionId,
        cycleNumber: (last?.n ?? 0) + 1,
        analysisPrompt: stripNul(prompt),
        status: 'analyzing',
        createdAt: Date.now(),
      })
      .returning();
    return mapCycle(row);
  });
}

/** Returns false when the user has no cycle with this id on the session. */
export async function deleteAnalysisCycle(
  userId: string,
  sessionId: string,
  cycleId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(executionAnalysisCycles)
    .where(inSession(userId, sessionId, cycleId))
    .returning({ id: executionAnalysisCycles.id });
  return deleted.length > 0;
}

/** The cycle's status, or null when the user has no cycle with this id on the session. */
export async function getAnalysisCycleStatus(
  userId: string,
  sessionId: string,
  cycleId: string,
): Promise<string | null> {
  const [cycle] = await getDb()
    .select({ status: executionAnalysisCycles.status })
    .from(executionAnalysisCycles)
    .where(inSession(userId, sessionId, cycleId));
  return cycle?.status ?? null;
}

function statJsonl(
  filePath: string,
): { lines: number; sizeBytes: number } | null {
  try {
    const sizeBytes = fs.statSync(filePath).size;
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.length === 0 ? 0 : content.split('\n').length;
    return { lines, sizeBytes };
  } catch {
    return null;
  }
}

/**
 * Everything the analysis prompt says about a session, from the user's own
 * feedback, improvement cycles and earlier analyses only; null when the
 * session is not `userId`'s.
 */
export async function buildPromptData(
  userId: string,
  sessionId: string,
  session: import('@/types/session').Session,
  sourceId?: string,
) {
  if (!(await ownsSession(userId, sessionId))) return null;
  const sessionFilePath = await getSessionFilePath(userId, sessionId);
  let projectDir = session.project;
  if (sessionFilePath) {
    const cwdFromHeader = readCwdFromJsonl(sessionFilePath);
    if (cwdFromHeader) {
      projectDir = cwdFromHeader;
    } else {
      const metaDir = path.dirname(sessionFilePath);
      const dirName = path.basename(metaDir);
      projectDir = decodeProjectPath(dirName);
    }
  }

  const agentIds = session.agents.map((a) => a.id);
  const recordedPaths = new Map(
    agentIds.length > 0
      ? (
          await getDb()
            .select({ id: agentsTable.id, jsonlPath: agentsTable.jsonlPath })
            .from(agentsTable)
            .where(inArray(agentsTable.id, agentIds))
        ).map((r) => [r.id, r.jsonlPath])
      : [],
  );
  const agentJsonlPaths = new Map<string, string>();
  for (const agent of session.agents) {
    const jsonlPath = recordedPaths.get(agent.id);
    if (jsonlPath) {
      agentJsonlPaths.set(agent.id, jsonlPath);
    } else if (sessionFilePath) {
      const fallback = path.join(
        path.dirname(sessionFilePath),
        `${agent.conversationId || agent.id}.jsonl`,
      );
      agentJsonlPaths.set(agent.id, fallback);
    }
  }

  const db = getDb();
  const feedbackItems = await db
    .select()
    .from(feedbackItemsTable)
    .where(
      and(
        eq(feedbackItemsTable.userId, userId),
        eq(feedbackItemsTable.sessionId, sessionId),
      ),
    )
    .orderBy(asc(feedbackItemsTable.createdAt));

  const artifacts = await db
    .select()
    .from(artifactsTable)
    .where(eq(artifactsTable.sessionId, sessionId))
    .orderBy(asc(artifactsTable.timestamp));

  const improvementCycles = await db
    .select()
    .from(improvementCyclesTable)
    .where(
      and(
        eq(improvementCyclesTable.userId, userId),
        eq(improvementCyclesTable.sessionId, sessionId),
      ),
    )
    .orderBy(asc(improvementCyclesTable.cycleNumber));

  const facts = await computeExecutionFacts(userId, session);

  // Load full tool call timeline for every agent + collect skill definition paths
  const agentToolTimelines = new Map<string, PromptToolCall[]>();
  const agentJsonlStats = new Map<
    string,
    { lines: number; sizeBytes: number }
  >();
  const skillDefinitionPaths = new Map<string, string>();
  for (const agent of session.agents) {
    const jsonlPath = agentJsonlPaths.get(agent.id);
    if (!jsonlPath || !fs.existsSync(jsonlPath)) continue;

    const stat = statJsonl(jsonlPath);
    if (stat) agentJsonlStats.set(agent.id, stat);

    try {
      const parsed = parseJsonlFile(jsonlPath);

      // Collect skill definition file paths
      for (const skill of parsed.invokedSkills) {
        if (skill.name && skill.path && !skillDefinitionPaths.has(skill.name)) {
          skillDefinitionPaths.set(skill.name, skill.path);
        }
      }

      const resolved = resolveToolCalls(parsed.messages);
      if (resolved.length === 0) continue;

      const calls: PromptToolCall[] = resolved.map((tc) => ({
        name: tc.name,
        inputSummary: tc.input ? summarizeToolInput(tc.input) : '',
        isError: tc.isError,
        errorMessage:
          tc.isError && tc.result
            ? (typeof tc.result === 'string'
                ? tc.result
                : JSON.stringify(tc.result)
              ).slice(0, 300)
            : undefined,
        durationMs: tc.durationMs,
      }));
      agentToolTimelines.set(agent.id, calls);
    } catch {
      /* skip agents whose JSONL can't be parsed */
    }
  }

  // Detect external skill/agent directories — directories outside the session's
  // project that contain .claude/skills or .claude/agents used during the run.
  const externalSkillDirs = new Set<string>();
  if (skillDefinitionPaths.size > 0) {
    for (const skillPath of skillDefinitionPaths.values()) {
      if (!skillPath) continue;
      const dir = skillPath.replace(/[\\/][^\\/]+$/, '');
      const root = dir
        .replace(/[\\/]\.claude[\\/]skills$/, '')
        .replace(/[\\/]\.claude[\\/]agents$/, '');
      if (root && root.toLowerCase() !== projectDir.toLowerCase()) {
        externalSkillDirs.add(dir);
      }
    }
  }
  // Also detect .claude/agents dirs for agent types used in the session
  if (externalSkillDirs.size > 0) {
    for (const skillDir of [...externalSkillDirs]) {
      const agentsDir = skillDir.replace(/[\\/]skills$/, path.sep + 'agents');
      try {
        if (fs.statSync(agentsDir).isDirectory()) {
          externalSkillDirs.add(agentsDir);
        }
      } catch {
        /* no agents dir — fine */
      }
    }
  }

  // Resolve agent (subagent-type) definition file paths server-side, the same
  // way skill definitions are resolved above — otherwise the analyzing agent
  // has to search for its own definition files, the exact failure mode that
  // previously caused a skill-analysis run to spiral into aimless exploration.
  // Skipped for WSL-sourced sessions since projectDir is a Linux path the
  // Windows-side Node process can't fs.existsSync.
  const agentDefinitionPaths = new Map<string, string>();
  if (!getWslDistro(sourceId)) {
    const subagentTypes = new Set(
      session.agents
        .map((a) => a.subagentType)
        .filter((t): t is string => !!t && t !== 'fork'),
    );
    const agentDirCandidates = [
      path.join(projectDir, '.claude', 'agents'),
      ...[...externalSkillDirs].filter(
        (dir) => path.basename(dir) === 'agents',
      ),
    ];
    for (const subagentType of subagentTypes) {
      for (const dir of agentDirCandidates) {
        const candidate = path.join(dir, `${subagentType}.md`);
        if (fs.existsSync(candidate)) {
          agentDefinitionPaths.set(subagentType, candidate);
          break;
        }
      }
    }
  }

  // Prior AI analyses of this same session — queried before the new cycle
  // row is inserted, so this only ever contains earlier runs. Lets the
  // prompt trace whether a previous recommendation held instead of
  // re-deriving it blind on every re-run.
  const priorCycleRows = await db
    .select({
      cycleNumber: executionAnalysisCycles.cycleNumber,
      status: executionAnalysisCycles.status,
      executionFindings: executionAnalysisCycles.executionFindings,
      createdAt: executionAnalysisCycles.createdAt,
    })
    .from(executionAnalysisCycles)
    .where(ownCycles(userId, sessionId))
    .orderBy(asc(executionAnalysisCycles.cycleNumber));
  const priorExecutionAnalyses =
    priorCycleRows.length > 0
      ? priorCycleRows.map((c) => ({
          cycleNumber: c.cycleNumber,
          createdAt: new Date(c.createdAt).toISOString(),
          status: c.status as string,
          executionFindings:
            (c.executionFindings as
              { severity: string; title: string }[] | null) ?? null,
        }))
      : undefined;

  return {
    session,
    projectDir,
    externalSkillDirs: [...externalSkillDirs],
    facts,
    agentJsonlPaths,
    agentJsonlStats: agentJsonlStats.size > 0 ? agentJsonlStats : undefined,
    agentToolTimelines,
    artifacts,
    feedbackItems,
    improvementCycles:
      improvementCycles.length > 0 ? improvementCycles : undefined,
    skillDefinitionPaths:
      skillDefinitionPaths.size > 0 ? skillDefinitionPaths : undefined,
    agentDefinitionPaths:
      agentDefinitionPaths.size > 0 ? agentDefinitionPaths : undefined,
    priorExecutionAnalyses,
  };
}

function summarizeToolInput(input: Record<string, unknown>): string {
  if (input.file_path) return `file_path: ${String(input.file_path)}`;
  if (input.command) return String(input.command).slice(0, 120);
  if (input.pattern) return `pattern: ${String(input.pattern)}`;
  if (input.query) return `query: ${String(input.query).slice(0, 120)}`;
  if (input.prompt) return String(input.prompt).slice(0, 120);
  if (input.skill) return `skill: ${String(input.skill)}`;
  if (input.old_string != null)
    return `file_path: ${String(input.file_path || '?')}`;
  const s = JSON.stringify(input);
  return s.length > 120 ? s.slice(0, 117) + '...' : s;
}
