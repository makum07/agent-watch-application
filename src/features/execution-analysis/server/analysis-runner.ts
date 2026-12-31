import { and, eq } from 'drizzle-orm';
import type {
  ExecutionEnhancementOpportunity,
  ExecutionFinding,
  ExecutionOutcomeFinding,
} from '@/types/analytics';
import { getDb } from '@/lib/db/client';
import { executionAnalysisCycles } from '@/lib/db/schema/analysis';
import { agents } from '@/lib/db/schema/sessions';
import { stripNul } from '@/lib/db/write-helpers';
import { getWslDistro } from '@/lib/sources';
import type { StreamEntry } from '@/types/feedback';
import { runClaudeCliOneShot } from '@/lib/services/claude-cli';
import {
  translateStreamEvent,
  createStreamLogger,
  extractJsonFence,
  extractResolvedModel,
  extractCliSessionId,
} from '@/lib/stream-entries';
import { createCycleBroadcaster } from '@/lib/services/cli-stream-log';
import { sanitizeClaudeCliModel } from '@/lib/claude-models';

// Runs an execution analysis: drives the Claude Code CLI with the prompt, streams its
// progress over the WebSocket and stores the parsed findings on the cycle.

type CycleUpdate = {
  status?: string;
  analysisResponse?: string | null;
  executionFindings?: ExecutionFinding[] | null;
  outcomeFindings?: ExecutionOutcomeFinding[] | null;
  enhancementOpportunities?: ExecutionEnhancementOpportunity[] | null;
  streamEntries?: StreamEntry[] | null;
  model?: string | null;
  cliSessionId?: string | null;
};

export async function updateExecutionAnalysisCycle(
  userId: string,
  cycleId: string,
  updates: CycleUpdate,
): Promise<void> {
  const set: Partial<typeof executionAnalysisCycles.$inferInsert> = {};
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
  if (updates.analysisResponse !== undefined)
    set.analysisResponse = updates.analysisResponse;
  if (updates.executionFindings !== undefined)
    set.executionFindings = updates.executionFindings;
  if (updates.outcomeFindings !== undefined)
    set.outcomeFindings = updates.outcomeFindings;
  if (updates.enhancementOpportunities !== undefined)
    set.enhancementOpportunities = updates.enhancementOpportunities;
  if (updates.streamEntries !== undefined)
    set.streamEntries = updates.streamEntries;
  if (updates.model !== undefined) set.model = updates.model;
  if (updates.cliSessionId !== undefined)
    set.cliSessionId = updates.cliSessionId;

  if (Object.keys(set).length === 0) return;
  // Everything here comes from Claude's stream, which may carry NUL
  // characters that Postgres text and jsonb reject.
  await getDb()
    .update(executionAnalysisCycles)
    .set(stripNul(set))
    .where(
      and(
        eq(executionAnalysisCycles.id, cycleId),
        eq(executionAnalysisCycles.userId, userId),
      ),
    );
}

// The run outlives the request that started it, so a failed write has no
// caller to go to: log it instead of letting it become an unhandled
// rejection that stops the server.
function updateInBackground(
  userId: string,
  cycleId: string,
  updates: CycleUpdate,
): void {
  updateExecutionAnalysisCycle(userId, cycleId, updates).catch((err) =>
    console.error(`Could not update analysis cycle ${cycleId}:`, err),
  );
}

export async function runExecutionAnalysis(
  userId: string,
  cycleId: string,
  sessionId: string,
  prompt: string,
  cwd?: string,
  externalSkillDirs: string[] = [],
  sourceId?: string,
  model?: string,
): Promise<void> {
  const resolvedModel = sanitizeClaudeCliModel(model);
  const broadcast = createCycleBroadcaster(userId, { sessionId, cycleId });
  const log = createStreamLogger('ea');

  try {
    broadcast('execution_analysis_started', {});
    await updateExecutionAnalysisCycle(userId, cycleId, {
      status: 'analyzing',
    });

    log.push({
      kind: 'system',
      text: `Starting execution analysis for session ${sessionId.slice(0, 12)}...`,
    });

    function handleStreamEvent(event: Record<string, unknown>) {
      broadcast('execution_analysis_stream_event', { event });
      const resolvedActualModel = extractResolvedModel(event);
      const cliSessionId = extractCliSessionId(event);
      if (resolvedActualModel || cliSessionId) {
        updateInBackground(userId, cycleId, {
          model: resolvedActualModel,
          cliSessionId,
        });
      }
      for (const entry of translateStreamEvent(event)) log.push(entry);
    }

    // No timeoutMs: duration scales with agent count and response depth
    // rather than a fixed budget. The stop button (cancelJob, wired through
    // `jobId` below) is the user's control for ending a run early.
    const {
      exitCode,
      stderr,
      fullText: responseText,
      cancelled,
    } = await runClaudeCliOneShot({
      prompt,
      cwd,
      model: resolvedModel,
      permission: { mode: 'skipPermissions' },
      externalDirs: externalSkillDirs,
      wslDistro: getWslDistro(sourceId),
      onEvent: handleStreamEvent,
      jobId: cycleId,
    });

    if (cancelled) {
      log.push({ kind: 'system', text: 'Analysis stopped by user.' });
      await updateExecutionAnalysisCycle(userId, cycleId, {
        status: 'cancelled',
        analysisResponse: responseText || null,
        streamEntries: log.entries.length > 0 ? log.entries : null,
      });
      broadcast('execution_analysis_failed', {
        error: 'Stopped by user',
        cancelled: true,
      });
      return;
    }

    // Salvages a partial executionFindings block if the model had already
    // written one before being cut off — a non-zero exit means the run
    // didn't finish cleanly, but any usable findings it did produce
    // shouldn't be thrown away.
    const salvaged = extractJsonFence(responseText);
    const salvagedFindings =
      salvaged && Array.isArray(salvaged.executionFindings)
        ? (salvaged.executionFindings as ExecutionFinding[])
        : null;

    if (exitCode !== 0) {
      const errorDetail =
        stderr.trim() || `Process exited with code ${exitCode}`;
      log.push({
        kind: 'system',
        text: `Analysis process failed (exit code ${exitCode}): ${errorDetail.slice(0, 500)}`,
      });
      if (salvagedFindings) {
        log.push({
          kind: 'system',
          text: `Salvaged ${salvagedFindings.length} finding(s) from the partial response before the failure.`,
        });
      }
      await updateExecutionAnalysisCycle(userId, cycleId, {
        status: 'failed',
        analysisResponse: responseText || null,
        executionFindings: salvagedFindings,
        streamEntries: log.entries.length > 0 ? log.entries : null,
      });
      broadcast('execution_analysis_failed', {
        error: errorDetail.slice(0, 300),
      });
      return;
    }

    const fullResponse = responseText;

    if (!fullResponse.trim()) {
      const hint = stderr.trim()
        ? `stderr: ${stderr.trim().slice(0, 300)}`
        : 'No output received from Claude';
      log.push({
        kind: 'system',
        text: `Analysis produced no output. ${hint}`,
      });
      await updateExecutionAnalysisCycle(userId, cycleId, {
        status: 'failed',
        streamEntries: log.entries.length > 0 ? log.entries : null,
      });
      broadcast('execution_analysis_failed', {
        error: 'Analysis produced no output',
      });
      return;
    }

    let executionFindings: ExecutionFinding[] | null = null;
    const parsed = extractJsonFence(fullResponse);
    if (parsed && Array.isArray(parsed.executionFindings)) {
      executionFindings = parsed.executionFindings as ExecutionFinding[];
    }
    let outcomeFindings:
      import('@/types/analytics').ExecutionOutcomeFinding[] | null = null;
    if (parsed && Array.isArray(parsed.outcomeFindings)) {
      outcomeFindings =
        parsed.outcomeFindings as import('@/types/analytics').ExecutionOutcomeFinding[];
    }
    let enhancementOpportunities:
      import('@/types/analytics').ExecutionEnhancementOpportunity[] | null =
      null;
    if (parsed && Array.isArray(parsed.enhancementOpportunities)) {
      enhancementOpportunities =
        parsed.enhancementOpportunities as import('@/types/analytics').ExecutionEnhancementOpportunity[];
    }

    // The model is asked to copy an agent id verbatim from the prompt, but
    // free-form generation can still shorten or invent one. An id that
    // matches no real agent can never be resolved back to a name in the UI,
    // so strip the attribution rather than carry a dead id forward — the
    // finding still shows, just without the (broken) add-as-feedback action.
    if (executionFindings || outcomeFindings || enhancementOpportunities) {
      const realAgentIds = new Set(
        (
          await getDb()
            .select({ id: agents.id })
            .from(agents)
            .where(eq(agents.sessionId, sessionId))
        ).map((r) => r.id),
      );
      let droppedCount = 0;
      for (const rec of executionFindings ?? []) {
        if (rec.agentId && !realAgentIds.has(rec.agentId)) {
          droppedCount++;
          delete rec.agentId;
          delete rec.feedbackText;
          delete rec.feedbackCategory;
        }
      }
      for (const finding of outcomeFindings ?? []) {
        if (finding.agentId && !realAgentIds.has(finding.agentId)) {
          droppedCount++;
          delete finding.agentId;
          delete finding.feedbackText;
          delete finding.feedbackCategory;
        }
      }
      for (const opp of enhancementOpportunities ?? []) {
        if (opp.agentId && !realAgentIds.has(opp.agentId)) {
          droppedCount++;
          delete opp.agentId;
          delete opp.feedbackText;
          delete opp.feedbackCategory;
        }
      }
      if (droppedCount > 0) {
        log.push({
          kind: 'system',
          text: `Dropped agent attribution on ${droppedCount} item(s) — the model's agentId didn't match any agent in this session.`,
        });
      }
    }

    log.push({
      kind: 'system',
      text: `Analysis completed. ${executionFindings?.length ?? 0} execution findings, ${outcomeFindings?.length ?? 0} outcome findings, ${enhancementOpportunities?.length ?? 0} enhancement opportunities generated.`,
    });

    await updateExecutionAnalysisCycle(userId, cycleId, {
      status: 'completed',
      analysisResponse: fullResponse,
      executionFindings,
      outcomeFindings,
      enhancementOpportunities,
      streamEntries: log.entries.length > 0 ? log.entries : null,
    });

    broadcast('execution_analysis_complete', { status: 'completed' });
  } catch (err) {
    log.push({ kind: 'system', text: `Analysis failed: ${String(err)}` });

    // Fall back to the bare status if the stream log is what failed to save,
    // so the cycle does not stay 'analyzing' forever.
    try {
      await updateExecutionAnalysisCycle(userId, cycleId, {
        status: 'failed',
        streamEntries: log.entries.length > 0 ? log.entries : null,
      });
    } catch {
      await updateExecutionAnalysisCycle(userId, cycleId, {
        status: 'failed',
      }).catch((writeErr) =>
        console.error(
          `Could not record the failure of analysis cycle ${cycleId}:`,
          writeErr,
        ),
      );
    }
    broadcast('execution_analysis_failed', { error: String(err) });
  }
}
