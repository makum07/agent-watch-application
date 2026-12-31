import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import {
  agents as agentsTable,
  artifacts as artifactsTable,
  conversations,
  messageSearch,
  timelineEvents,
} from '@/lib/db/schema/sessions';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { sourceIdFor } from '@/lib/db/source-id';
import { inBatches, stripNul, toEpochMs } from '@/lib/db/write-helpers';
import {
  parseJsonlFile,
  listProjectDirs,
  listJsonlFiles,
  decodeProjectPath,
  getProjectDisplayName,
  getClaudeProjectsDir,
  resolveProjectCwd,
  relativeToHome,
} from '@/lib/parser/jsonl-parser';
import { correlateAgents } from '@/lib/parser/agent-correlator';
import { extractArtifacts } from '@/lib/parser/artifact-extractor';
import type { Session, Agent, SkillInvocation } from '@/types/session';
import { isPermissionDenial } from '@/lib/utils';
import { estimateAgentCost } from '@/lib/pricing/pricebank';
import { registerSkillExecutions } from '@/lib/services/skill-executions';
import { singleFlight } from '@/lib/services/single-flight';

export interface DiscoveredSession {
  id: string;
  filePath: string;
  projectDir: string;
  projectPath: string;
  projectDisplayName: string;
  created: string;
  lastModified: string;
}

export function discoverSessions(sourceId?: string): DiscoveredSession[] {
  const projectsDir = getClaudeProjectsDir(sourceId);
  if (!fs.existsSync(projectsDir)) return [];

  const sessions: DiscoveredSession[] = [];
  const projectDirs = listProjectDirs(sourceId);

  for (const dirName of projectDirs) {
    const projectDir = path.join(projectsDir, dirName);
    const files = listJsonlFiles(projectDir);
    const realCwd = resolveProjectCwd(files);
    const projectPath = realCwd || decodeProjectPath(dirName);
    const projectDisplayName = realCwd
      ? relativeToHome(realCwd)
      : getProjectDisplayName(dirName);

    for (const filePath of files) {
      try {
        const stat = fs.statSync(filePath);
        const id = path.basename(filePath, '.jsonl');
        sessions.push({
          id,
          filePath,
          projectDir,
          projectPath,
          projectDisplayName,
          created: stat.birthtime.toISOString(),
          lastModified: stat.mtime.toISOString(),
        });
      } catch {
        continue;
      }
    }
  }

  return sessions.sort(
    (a, b) =>
      new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime(),
  );
}

/**
 * The sessions found on disk that `userId` may see: their own and those
 * nobody has indexed yet. A session another user indexed, or one nobody
 * claimed, is not theirs (ADR-0009), so lists leave it out as well.
 */
export async function visibleDiscoveredSessions(
  userId: string,
  discovered: DiscoveredSession[],
): Promise<DiscoveredSession[]> {
  const notMine = new Set<string>();
  for (const batch of inBatches(
    discovered.map((s) => s.id),
    5000,
  )) {
    const rows = await getDb()
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          inArray(conversations.id, batch),
          sql`${conversations.userId} is distinct from ${userId}`,
        ),
      );
    for (const row of rows) notMine.add(row.id);
  }
  return discovered.filter((s) => !notMine.has(s.id));
}

/**
 * Indexes a bounded batch of sessions that have never been opened in AgentWatch (so
 * they have no `conversations` row yet, and therefore no searchable message content).
 * Called opportunistically before a content search so coverage improves over repeated
 * searches without paying the cost of indexing an entire history in one request.
 * The sessions it indexes become `userId`'s; one any user already indexed is skipped.
 */
export async function backfillContentIndex(
  userId: string,
  sourceId?: string,
  limit = 8,
): Promise<number> {
  const discovered = discoverSessions(sourceId);
  const indexed = await getDb()
    .select({ id: conversations.id })
    .from(conversations);
  const indexedIds = new Set(indexed.map((r) => r.id));
  const missing = discovered
    .filter((s) => !indexedIds.has(s.id))
    .slice(0, limit);
  for (const s of missing) {
    try {
      await ingestSession(userId, s.id, sourceId);
    } catch {
      /* best-effort */
    }
  }
  return missing.length;
}

async function hasRow(query: PromiseLike<unknown[]>): Promise<boolean> {
  return (await query).length > 0;
}

/**
 * The session, indexed for `userId` if it needs (re-)indexing. A session is
 * the user's who indexed it first (ADR-0009): one another user indexed, or
 * that nobody has claimed, is not found, so the caller answers 404.
 */
export async function ingestSession(
  userId: string,
  sessionId: string,
  sourceId?: string,
): Promise<Session | null> {
  const db = getDb();

  const [existing] = await db
    .select({
      userId: conversations.userId,
      sourceId: conversations.sourceId,
      project: conversations.project,
      lastModified: conversations.lastModified,
    })
    .from(conversations)
    .where(eq(conversations.id, sessionId));
  if (existing && existing.userId !== userId) return null;

  // Only a row from this source counts as cached, as when each source had
  // its own database: a session another source indexed is looked up there.
  const cached =
    existing && existing.sourceId === sourceIdFor(sourceId)
      ? existing
      : undefined;

  const sessions = discoverSessions(sourceId);
  const found = sessions.find((s) => s.id === sessionId);

  if (!found) {
    if (cached) {
      return buildSessionFromDb(userId, sessionId);
    }
    return null;
  }

  // Keep the stored project name in sync with cwd-based resolution even when nothing else
  // needs a reindex — older rows were indexed before cwd resolution existed and are stuck
  // with a lossy dash-decoded directory name (see decodeProjectPath/getProjectDisplayName).
  if (cached) {
    const freshProject = found.projectDisplayName || found.projectPath;
    if (freshProject && freshProject !== cached.project) {
      await db
        .update(conversations)
        .set({ project: freshProject })
        .where(sessionOwnedBy(userId, sessionId));
    }
  }

  const one = sql<number>`1`;
  const anyAgent = (condition: SQL | undefined) =>
    hasRow(
      db
        .select({ one })
        .from(agentsTable)
        .where(and(eq(agentsTable.sessionId, sessionId), condition))
        .limit(1),
    );

  const [missingPrompt, hasSkillData, missingErrorCounts, hasMessageIndex] =
    cached
      ? await Promise.all([
          // Re-index if any non-root agent is missing its prompt (old schema gap)
          anyAgent(and(gt(agentsTable.depth, 0), isNull(agentsTable.prompt))),
          anyAgent(
            and(
              isNotNull(agentsTable.skillInvocations),
              ne(agentsTable.skillInvocations, sql`'[]'::jsonb`),
            ),
          ),
          // Re-index once if error/denial accounting hasn't been computed yet (v10 gap)
          anyAgent(isNull(agentsTable.deniedToolCount)),
          hasRow(
            db
              .select({ one })
              .from(messageSearch)
              .where(eq(messageSearch.sessionId, sessionId))
              .limit(1),
          ),
        ])
      : [false, false, false, false];

  // Re-index if no agents have skill data but the JSONL file contains Skill calls or invoked_skills (pre-v5 gap)
  let missingSkills = false;
  if (cached && !hasSkillData) {
    try {
      const content = fs.readFileSync(found.filePath, 'utf8');
      missingSkills =
        content.includes('"name":"Skill"') ||
        content.includes('"name": "Skill"') ||
        content.includes('"invoked_skills"') ||
        content.includes('"attributionSkill"');
    } catch {
      /* non-fatal */
    }
  }

  const shouldReindex =
    !cached ||
    new Date(found.lastModified).getTime() > (cached.lastModified ?? 0) ||
    missingPrompt ||
    missingSkills ||
    missingErrorCounts ||
    // Re-index once if this session predates the full-text message index (v14 gap)
    !hasMessageIndex;

  if (shouldReindex) {
    try {
      await indexSessionOnce(userId, found, sourceId);
    } catch (err) {
      console.error(`Failed to index session ${sessionId}:`, err);
    }
  }

  return buildSessionFromDb(userId, sessionId);
}

/**
 * Indexing deletes a session's rows and writes them again. Two requests for
 * the same session share one run instead of interleaving, and the
 * transaction (with an advisory lock, for other processes on the same
 * database) keeps readers from seeing a half-written session.
 */
function indexSessionOnce(
  userId: string,
  discovered: DiscoveredSession,
  sourceId?: string,
): Promise<void> {
  return singleFlight(`index-session:${userId}:${discovered.id}`, () =>
    indexSession(userId, discovered, sourceId),
  );
}

type AgentInsert = typeof agentsTable.$inferInsert;
type ArtifactInsert = typeof artifactsTable.$inferInsert;
type TimelineInsert = typeof timelineEvents.$inferInsert;
type MessageInsert = typeof messageSearch.$inferInsert;

async function indexSession(
  userId: string,
  discovered: DiscoveredSession,
  sourceId?: string,
): Promise<void> {
  const agents = correlateAgents(discovered.filePath, discovered.projectDir);
  const project = discovered.projectDisplayName || discovered.projectPath;

  const agentRows: AgentInsert[] = [];
  const artifactRows: ArtifactInsert[] = [];
  const timelineRows: TimelineInsert[] = [];
  const messageRows: MessageInsert[] = [];

  const agentIdMap = new Map<string, string>();
  const agentSkillMap: Array<{
    id: string;
    skillInvocations: SkillInvocation[];
  }> = [];
  for (const correlated of agents) {
    const agentId = crypto
      .createHash('sha256')
      .update(`${discovered.id}:${correlated.conversationId}`)
      .digest('hex')
      .slice(0, 16);
    agentIdMap.set(correlated.conversationId, agentId);
  }

  // Build a map of conversationId → parsed messages for prompt lookup
  const parsedByConvId = new Map(
    agents.map((a) => [a.conversationId, a.parsed.messages]),
  );

  for (const correlated of agents) {
    const agentId = agentIdMap.get(correlated.conversationId)!;
    const parentId = correlated.parentConversationId
      ? (agentIdMap.get(correlated.parentConversationId) ?? null)
      : null;

    const msgs = correlated.parsed.messages;
    const firstTimestamp = correlated.parsed.firstTimestamp;
    const lastTimestamp = correlated.parsed.lastTimestamp;

    // Index actual prompt/response text (user + assistant only) so sessions can be
    // found later by a remembered phrase, not just by title — see searchSessions().
    for (const msg of msgs) {
      if (msg.role === 'tool') continue;
      const text = msg.content
        .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        .map((b) => b.text)
        // Some transcripts embed non-printable control chars (e.g. word-level
        // diff/emphasis markers from workflow scripts) — strip so they never
        // leak into a search snippet shown to the user.
        .map((t) => t.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ''))
        .join('\n')
        .trim()
        .slice(0, 8000);
      if (!text) continue;
      messageRows.push({
        sessionId: discovered.id,
        role: msg.role,
        ts: toEpochMs(msg.timestamp),
        text,
      });
    }

    let totalInput = 0,
      totalOutput = 0,
      totalCacheCreate = 0,
      totalCacheRead = 0;
    let errorToolCount = 0,
      deniedToolCount = 0;
    let model = correlated.agentToolCall?.model || 'claude-sonnet-4-6';
    const toolCounts = new Map<string, number>();
    const skillInvocations: SkillInvocation[] = [];
    const pendingSkills = new Map<
      string,
      { skill: string; args: string | null; startTime: string }
    >();

    for (const msg of msgs) {
      if (msg.tokenUsage) {
        totalInput += msg.tokenUsage.input;
        totalOutput += msg.tokenUsage.output;
        totalCacheCreate += msg.tokenUsage.cacheCreation;
        totalCacheRead += msg.tokenUsage.cacheRead;
      }
      if (msg.model) model = msg.model;
      for (const block of msg.content) {
        if (block.type === 'tool_use') {
          toolCounts.set(block.name, (toolCounts.get(block.name) || 0) + 1);
          if (block.name === 'Skill') {
            pendingSkills.set(block.id, {
              skill: (block.input.skill as string) || 'unknown',
              args: (block.input.args as string) || null,
              startTime: msg.timestamp,
            });
          }
        }
        if (block.type === 'tool_result') {
          if (block.is_error) {
            errorToolCount++;
            const resultText = block.content
              .filter((b) => b.type === 'text')
              .map((b) => (b as { type: 'text'; text: string }).text)
              .join('\n');
            if (isPermissionDenial(resultText)) deniedToolCount++;
          }
          const pending = pendingSkills.get(block.tool_use_id);
          if (pending) {
            const startMs = new Date(pending.startTime).getTime();
            const endMs = new Date(msg.timestamp).getTime();
            skillInvocations.push({
              id: block.tool_use_id,
              skill: pending.skill,
              args: pending.args,
              startTime: pending.startTime,
              endTime: msg.timestamp,
              durationMs: endMs > startMs ? endMs - startMs : null,
            });
            pendingSkills.delete(block.tool_use_id);
          }
        }
      }
    }
    // Capture skills that completed without a matching tool_result
    for (const [id, pending] of pendingSkills) {
      skillInvocations.push({
        id,
        ...pending,
        endTime: null,
        durationMs: null,
      });
    }

    // Capture directly invoked skills (via /skill-name, appear as invoked_skills attachments)
    for (const invoked of correlated.parsed.invokedSkills) {
      const alreadyTracked = skillInvocations.some(
        (s) => s.skill === invoked.name,
      );
      if (!alreadyTracked) {
        skillInvocations.push({
          id: crypto
            .createHash('sha256')
            .update(
              `invoked:${discovered.id}:${invoked.name}:${invoked.timestamp || ''}`,
            )
            .digest('hex')
            .slice(0, 16),
          skill: invoked.name,
          args: null,
          startTime:
            invoked.timestamp ||
            correlated.parsed.firstTimestamp ||
            new Date().toISOString(),
          endTime: null,
          durationMs: null,
        });
      }
    }

    if (skillInvocations.length > 0) {
      agentSkillMap.push({ id: agentId, skillInvocations });
    }

    const children = agents
      .filter((a) => a.parentConversationId === correlated.conversationId)
      .sort((a, b) => {
        const aTime = a.parsed.firstTimestamp
          ? new Date(a.parsed.firstTimestamp).getTime()
          : 0;
        const bTime = b.parsed.firstTimestamp
          ? new Date(b.parsed.firstTimestamp).getTime()
          : 0;
        return aTime - bTime;
      })
      .map((a) => agentIdMap.get(a.conversationId)!)
      .filter(Boolean);

    const lastMsg = msgs[msgs.length - 1];
    const response =
      lastMsg?.role === 'assistant'
        ? extractText(lastMsg.content).slice(0, 2000)
        : null;

    // Resolve prompt: prefer meta.json field, then look up from parent's tool_use block
    let prompt: string | null = correlated.agentToolCall?.prompt ?? null;
    if (
      !prompt &&
      correlated.parentToolUseId &&
      correlated.parentConversationId
    ) {
      const parentMsgs =
        parsedByConvId.get(correlated.parentConversationId) ?? [];
      outer: for (const pmsg of parentMsgs) {
        for (const block of pmsg.content) {
          if (
            block.type === 'tool_use' &&
            block.id === correlated.parentToolUseId
          ) {
            const inp = block.input as Record<string, unknown>;
            prompt =
              (inp.prompt as string) || (inp.description as string) || null;
            break outer;
          }
        }
      }
    }

    const startTime = toEpochMs(firstTimestamp);
    const endTime = toEpochMs(lastTimestamp);

    agentRows.push(
      stripNul({
        id: agentId,
        sessionId: discovered.id,
        conversationId: correlated.conversationId,
        parentId,
        parentConversationId: correlated.parentConversationId,
        toolUseId: correlated.parentToolUseId,
        type:
          correlated.depth === 0
            ? 'orchestrator'
            : correlated.workflowRunId
              ? 'workflow'
              : 'subagent',
        subagentType:
          correlated.agentToolCall?.agentType ??
          correlated.agentToolCall?.subagentType ??
          null,
        model,
        status:
          deniedToolCount > 0 || errorToolCount > 0
            ? 'completed_with_errors'
            : 'completed',
        startTime,
        endTime,
        durationMs:
          startTime !== null && endTime !== null ? endTime - startTime : 0,
        prompt,
        description:
          correlated.agentLabel ??
          correlated.agentToolCall?.description ??
          null,
        response,
        schemaJson: null, // schema (not tracked for new format)
        isolation: null, // isolation (not tracked for new format)
        messageCount: msgs.length,
        tokensInput: totalInput,
        tokensOutput: totalOutput,
        tokensCacheCreation: totalCacheCreate,
        tokensCacheRead: totalCacheRead,
        tokensTotal:
          totalInput + totalOutput + totalCacheCreate + totalCacheRead,
        toolCallSummary: Array.from(toolCounts.entries()).map(
          ([name, count]) => ({ name, count }),
        ),
        children,
        depth: correlated.depth,
        jsonlPath: correlated.filePath,
        skillInvocations,
        errorToolCount,
        deniedToolCount,
      }),
    );

    if (startTime !== null) {
      timelineRows.push({
        sessionId: discovered.id,
        agentId,
        eventType: 'agent_start',
        timestamp: startTime,
        details: {},
      });
    }
    if (endTime !== null) {
      timelineRows.push({
        sessionId: discovered.id,
        agentId,
        eventType: 'agent_end',
        timestamp: endTime,
        details: {},
      });
    }

    for (const artifact of extractArtifacts(msgs, agentId, discovered.id)) {
      artifactRows.push(
        stripNul({
          id: artifact.id,
          sessionId: artifact.sessionId,
          agentId: artifact.agentId,
          type: artifact.type,
          filePath: artifact.filePath,
          toolName: artifact.toolName,
          timestamp: toEpochMs(artifact.timestamp),
          contentPreview: artifact.contentPreview,
          contentSize: artifact.contentSize,
          createdBy: artifact.agentId,
          modifiedBy: [],
          consumedBy: [],
        }),
      );
    }
  }

  const conversation = {
    sourceId: sourceIdFor(sourceId),
    project,
    created: toEpochMs(discovered.created),
    lastModified: toEpochMs(discovered.lastModified),
    filePath: discovered.filePath,
    status: 'completed',
  };

  const written = await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`index-session:${discovered.id}`}))`,
    );
    // The first user to index a session owns it; another user's row is
    // left alone, and so are its agents and the rest (ADR-0009).
    const [row] = await tx
      .insert(conversations)
      .values({ id: discovered.id, userId, ...conversation })
      .onConflictDoUpdate({
        target: conversations.id,
        set: conversation,
        setWhere: eq(conversations.userId, userId),
      })
      .returning({ id: conversations.id });
    if (!row) return false;

    if (agents.length === 0) return true;

    await tx
      .delete(agentsTable)
      .where(eq(agentsTable.sessionId, discovered.id));
    await tx
      .delete(artifactsTable)
      .where(eq(artifactsTable.sessionId, discovered.id));
    await tx
      .delete(timelineEvents)
      .where(eq(timelineEvents.sessionId, discovered.id));
    await tx
      .delete(messageSearch)
      .where(eq(messageSearch.sessionId, discovered.id));

    // Two correlated conversations can hash to the same agent id; the last
    // one wins.
    const uniqueAgents = [
      ...new Map(agentRows.map((row) => [row.id, row])).values(),
    ];
    for (const batch of inBatches(uniqueAgents)) {
      await tx.insert(agentsTable).values(batch);
    }
    for (const batch of inBatches(artifactRows)) {
      await tx.insert(artifactsTable).values(batch);
    }
    for (const batch of inBatches(timelineRows)) {
      await tx.insert(timelineEvents).values(batch);
    }
    for (const batch of inBatches(messageRows)) {
      await tx.insert(messageSearch).values(batch);
    }
    return true;
  });
  if (!written) return;

  // Register skill executions for cross-session skill intelligence
  if (agentSkillMap.length > 0) {
    try {
      await registerSkillExecutions(
        discovered.id,
        project,
        agentSkillMap,
        sourceId,
      );
    } catch (err) {
      console.error('Failed to register skill executions:', err);
    }
  }
}

async function buildSessionFromDb(
  userId: string,
  sessionId: string,
): Promise<Session | null> {
  const db = getDb();
  const [conv] = await db
    .select({
      project: conversations.project,
      created: conversations.created,
      lastModified: conversations.lastModified,
    })
    .from(conversations)
    .where(sessionOwnedBy(userId, sessionId));
  if (!conv) return null;

  const agentRows = await db
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.sessionId, sessionId))
    .orderBy(...agentIndexOrder);

  const agents: Agent[] = agentRows.map((row) => ({
    id: row.id,
    sessionId: row.sessionId,
    conversationId: row.conversationId,
    parentId: row.parentId,
    parentConversationId: row.parentConversationId,
    toolUseId: row.toolUseId,
    type: row.type as Agent['type'],
    subagentType: row.subagentType,
    model: row.model || 'claude-sonnet-4-6',
    status: (row.status as Agent['status']) || 'completed',
    errorToolCount: row.errorToolCount || 0,
    deniedToolCount: row.deniedToolCount || 0,
    startTime: row.startTime
      ? new Date(row.startTime).toISOString()
      : new Date().toISOString(),
    endTime: row.endTime ? new Date(row.endTime).toISOString() : null,
    durationMs: row.durationMs || 0,
    prompt: row.prompt,
    description: row.description,
    response: row.response,
    schema: (row.schemaJson as object | null) ?? null,
    isolation: row.isolation as Agent['isolation'],
    messageCount: row.messageCount || 0,
    tokenUsage: {
      input: row.tokensInput || 0,
      output: row.tokensOutput || 0,
      cacheCreation: row.tokensCacheCreation || 0,
      cacheRead: row.tokensCacheRead || 0,
      total: row.tokensTotal || 0,
    },
    toolCalls: (row.toolCallSummary as Agent['toolCalls'] | null) ?? [],
    skillInvocations:
      (row.skillInvocations as Agent['skillInvocations'] | null) ?? [],
    children: (row.children as Agent['children'] | null) ?? [],
    depth: row.depth || 0,
  }));

  const rootAgent = agents.find((a) => a.parentId === null) || agents[0];

  const totalTokens = agents.reduce((sum, a) => sum + a.tokenUsage.total, 0);
  const totalToolCalls = agents.reduce(
    (sum, a) => sum + a.toolCalls.reduce((s, t) => s + t.count, 0),
    0,
  );

  const modelCounts = new Map<string, number>();
  for (const a of agents) {
    modelCounts.set(
      a.model,
      (modelCounts.get(a.model) || 0) + a.tokenUsage.total,
    );
  }
  const primaryModel =
    [...modelCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ||
    'claude-sonnet-4-6';

  const startTime = rootAgent?.startTime
    ? new Date(rootAgent.startTime).getTime()
    : Date.now();
  const endTimes = agents
    .filter((a) => a.endTime)
    .map((a) => new Date(a.endTime!).getTime());
  const endTime = endTimes.length ? Math.max(...endTimes) : startTime;
  const wallClock = endTime - startTime;
  const agentTime = agents.reduce((sum, a) => sum + a.durationMs, 0);

  const costByModel: Record<string, number> = {};
  for (const a of agents) {
    const cost = estimateAgentCost(a.tokenUsage, a.model);
    costByModel[a.model] = (costByModel[a.model] || 0) + cost;
  }
  const totalCost = Object.values(costByModel).reduce((s, c) => s + c, 0);

  return {
    id: sessionId,
    project: conv.project,
    created: conv.created
      ? new Date(conv.created).toISOString()
      : new Date().toISOString(),
    lastModified: conv.lastModified
      ? new Date(conv.lastModified).toISOString()
      : new Date().toISOString(),
    status: 'completed',
    totalMessages: agents.reduce((s, a) => s + a.messageCount, 0),
    totalTokens,
    totalAgents: agents.length,
    totalToolCalls,
    primaryModel,
    duration: {
      wallClock,
      agentTime,
      parallelismFactor: wallClock > 0 ? agentTime / wallClock : 1,
    },
    estimatedCost: { total: totalCost, byModel: costByModel },
    agents,
    rootAgentId: rootAgent?.id || '',
  };
}

/**
 * The order a session's agents are listed in: the orchestrator first, then
 * by start time. Postgres does not promise insertion order, so queries that
 * list agents sort by this.
 */
export const agentIndexOrder = [
  asc(agentsTable.depth),
  sql`${agentsTable.startTime} asc nulls last`,
  asc(agentsTable.id),
];

function extractText(
  content: import('@/types/session').ContentBlock[],
): string {
  return content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { type: 'text'; text: string }).text)
    .join('\n');
}

/** Re-indexes the session for `userId`; null when it is not found or not theirs. */
export async function forceReindex(
  userId: string,
  sessionId: string,
  sourceId?: string,
): Promise<Session | null> {
  const [existing] = await getDb()
    .select({ userId: conversations.userId })
    .from(conversations)
    .where(eq(conversations.id, sessionId));
  if (existing && existing.userId !== userId) return null;

  const sessions = discoverSessions(sourceId);
  const found = sessions.find((s) => s.id === sessionId);
  if (!found) return null;

  // Indexing replaces the session's agents, artifacts, timeline and message
  // text in one transaction. The conversations row is updated in place: rows
  // in other tables (skill executions, analysis cycles) point at it.
  await indexSessionOnce(userId, found, sourceId);
  return buildSessionFromDb(userId, sessionId);
}

export async function getAgentMessages(
  userId: string,
  sessionId: string,
  agentId: string,
  page = 0,
  limit = 50,
) {
  const agent = await getAgentFileInfo(userId, agentId);
  if (!agent || agent.sessionId !== sessionId) return null;

  // Primary: use stored jsonl_path (correct for both root agents and subagents)
  let convPath: string;
  if (agent.jsonlPath && fs.existsSync(agent.jsonlPath)) {
    convPath = agent.jsonlPath;
  } else {
    // Fallback: derive from conversations table (works for root orchestrator only)
    const filePath = await getSessionFilePath(userId, sessionId);
    if (!filePath) return null;
    const projectDir = path.dirname(filePath);
    convPath = path.join(projectDir, `${agent.conversationId}.jsonl`);
  }

  if (!fs.existsSync(convPath)) {
    return { messages: [], total: 0, hasMore: false, page };
  }

  const parsed = parseJsonlFile(convPath);
  const start = page * limit;
  const paginated = parsed.messages.slice(start, start + limit);

  return {
    messages: paginated,
    total: parsed.messages.length,
    hasMore: start + limit < parsed.messages.length,
    page,
  };
}

/**
 * The path of a session's root JSONL file, as recorded when it was indexed;
 * null when the session is not `userId`'s.
 */
export async function getSessionFilePath(
  userId: string,
  sessionId: string,
): Promise<string | null> {
  const [conv] = await getDb()
    .select({ filePath: conversations.filePath })
    .from(conversations)
    .where(sessionOwnedBy(userId, sessionId));
  return conv?.filePath ?? null;
}

/** An agent's conversation id and recorded JSONL path, if its session is `userId`'s. */
export async function getAgentFileInfo(userId: string, agentId: string) {
  const [agent] = await getDb()
    .select({
      sessionId: agentsTable.sessionId,
      conversationId: agentsTable.conversationId,
      jsonlPath: agentsTable.jsonlPath,
    })
    .from(agentsTable)
    .innerJoin(conversations, sessionOwnedBy(userId, agentsTable.sessionId))
    .where(eq(agentsTable.id, agentId));
  return agent ?? null;
}
