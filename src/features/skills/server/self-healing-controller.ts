import { eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { skills } from '@/lib/db/schema/skills';
import { getWsServer } from '@/lib/websocket/ws-server';
import type {
  AnalysisRecommendation,
  SkillGrowthOpportunity,
  PhaseGrowthOpportunity,
} from '@/types/skills';
import {
  getSkillDetail,
  checkSelfHealingThreshold,
  listSkillFeedbackIds,
} from './skill-registry';
import {
  createAnalysisCycle,
  updateAnalysisCycle,
  type AnalysisCycleUpdate,
} from './skill-analysis-cycles';
import {
  registerActiveCycle,
  unregisterActiveCycle,
  resolveApproval,
} from '@/lib/hooks/permission-state';
import { getWslDistro } from '@/lib/sources';
import {
  runClaudeCliOneShot,
  writePermissionHookSettings,
} from '@/lib/services/claude-cli';
import {
  translateStreamEvent,
  createStreamLogger,
  extractJsonFence,
  extractResolvedModel,
  extractCliSessionId,
} from '@/lib/stream-entries';
import { createCycleBroadcaster } from '@/lib/services/cli-stream-log';
import { sanitizeClaudeCliModel } from '@/lib/claude-models';
import {
  getDeferredContextFileDirs,
  severityRank,
  generateAnalysisPrompt,
  generatePromptPreview,
} from './skill-analysis-prompt';
import {
  resolveSkillProjectCwd,
  resolveExternalSkillDirs,
  resolveSkillDefinitionPath,
} from './skill-definition';

// A run outlives the request that started it, so a failed write has no
// caller to go to: log it instead of letting it become an unhandled
// rejection that stops the server.
function updateInBackground(
  userId: string,
  cycleId: string,
  updates: AnalysisCycleUpdate,
): void {
  updateAnalysisCycle(userId, cycleId, updates).catch((err) =>
    console.error(`Could not update skill analysis cycle ${cycleId}:`, err),
  );
}

/** Records a failure even when the fuller update is what failed to save. */
async function markFailed(
  userId: string,
  cycleId: string,
  updates: AnalysisCycleUpdate = {},
): Promise<void> {
  try {
    await updateAnalysisCycle(userId, cycleId, {
      ...updates,
      status: 'failed',
    });
  } catch {
    await updateAnalysisCycle(userId, cycleId, { status: 'failed' }).catch(
      (err) =>
        console.error(
          `Could not record the failure of skill analysis cycle ${cycleId}:`,
          err,
        ),
    );
  }
}

export async function runSkillAnalysis(
  userId: string,
  cycleId: string,
  skillId: string,
  customPrompt?: string,
  sourceId?: string,
  model?: string,
): Promise<void> {
  const resolvedModel = sanitizeClaudeCliModel(model);

  const broadcast = createCycleBroadcaster(userId, { skillId, cycleId });
  const log = createStreamLogger('sa');

  try {
    broadcast('skill_analysis_started', {});

    const detail = await getSkillDetail(userId, skillId, sourceId);
    if (!detail) {
      await updateAnalysisCycle(userId, cycleId, { status: 'failed' });
      broadcast('skill_analysis_failed', { error: 'Skill not found' });
      return;
    }

    const skillCwd = resolveSkillProjectCwd(detail.skill.project, sourceId);

    log.push({
      kind: 'system',
      text: `Starting skill analysis for "${detail.skill.name}" (${detail.skill.project})${skillCwd ? ` in ${skillCwd}` : ''}...`,
    });

    const externalDirs = skillCwd
      ? await resolveExternalSkillDirs(userId, skillId, skillCwd)
      : [];

    // WSL-sourced skill: cwd is a native Linux path — a Windows-side spawn
    // can't cd into it (cmd.exe rejects UNC paths as a cwd). Route through
    // `wsl -d <distro> -- bash -lc` so PATH additions (nvm, ~/.local/bin)
    // still resolve `claude`, same fix already proven for other flows.
    const wslDistro = getWslDistro(sourceId);

    // Resolved after skillCwd/externalDirs above (not before) so the model
    // gets an exact file path to Read instead of having to search for it —
    // skip resolution for WSL, whose cwd is a Linux path this Windows-side
    // process can't stat.
    const definition = wslDistro
      ? null
      : resolveSkillDefinitionPath(detail.skill.name, skillCwd, externalDirs);
    const prompt =
      customPrompt || generateAnalysisPrompt(detail.skill, detail, definition);

    // Deferred (too-large-to-inline) context files live on this (Windows)
    // process's disk — spawnClaudeCli translates every --add-dir target to
    // /mnt/<drive> itself when routing through wsl, so pass raw paths here.
    const contextDirs = getDeferredContextFileDirs(
      detail.contextFiles,
      detail.projectContextFiles,
    );

    function handleStreamEvent(event: Record<string, unknown>) {
      broadcast('skill_analysis_stream_event', { event });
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

    // No timeoutMs: analyses now include a Current Status writeup, richer
    // per-finding evidence/confidence, and a Growth Opportunities section,
    // and can legitimately read a large attached audit document — duration
    // varies with input size rather than fitting a fixed budget. The stop
    // button (cancelJob, wired through `jobId` below) is the user's control
    // for ending a run early; matches applySkillFix, which has never had
    // a timeout since it can genuinely wait a long time on browser approvals.
    const {
      exitCode,
      stderr,
      fullText: responseText,
      cancelled,
    } = await runClaudeCliOneShot({
      prompt,
      cwd: skillCwd || undefined,
      model: resolvedModel,
      permission: { mode: 'skipPermissions' },
      externalDirs: [...externalDirs, ...contextDirs],
      wslDistro,
      onEvent: handleStreamEvent,
      jobId: cycleId,
    });

    if (cancelled) {
      log.push({ kind: 'system', text: 'Analysis stopped by user.' });
      await updateAnalysisCycle(userId, cycleId, {
        status: 'cancelled',
        analysisResponse: responseText || null,
        streamEntries: log.entries.length > 0 ? log.entries : null,
      });
      broadcast('skill_analysis_failed', {
        error: 'Stopped by user',
        cancelled: true,
      });
      return;
    }

    if (exitCode !== 0) {
      const errorDetail =
        stderr.trim() || `Process exited with code ${exitCode}`;
      log.push({
        kind: 'system',
        text: `Analysis process failed (exit code ${exitCode}): ${errorDetail.slice(0, 500)}`,
      });
      await markFailed(userId, cycleId, {
        analysisResponse: responseText || null,
        streamEntries: log.entries.length > 0 ? log.entries : null,
      });
      broadcast('skill_analysis_failed', { error: errorDetail.slice(0, 300) });
      return;
    }

    const fullResponse = responseText;

    let recommendations: AnalysisRecommendation[] | null = null;
    let fixPrompt: string | null = null;
    let currentStatus: string | null = null;
    let growthOpportunities: SkillGrowthOpportunity[] | null = null;
    let phaseGrowthOpportunities: PhaseGrowthOpportunity[] | null = null;
    const parsed = extractJsonFence(fullResponse);
    if (parsed) {
      if (Array.isArray(parsed.recommendations)) {
        recommendations = (
          parsed.recommendations as AnalysisRecommendation[]
        ).sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
      }
      if (typeof parsed.fixPrompt === 'string') {
        fixPrompt = parsed.fixPrompt;
      }
      if (typeof parsed.currentStatus === 'string') {
        currentStatus = parsed.currentStatus;
      }
      if (Array.isArray(parsed.growthOpportunities)) {
        growthOpportunities = (
          parsed.growthOpportunities as SkillGrowthOpportunity[]
        ).sort((a, b) => severityRank(a.impact) - severityRank(b.impact));
      }
      if (Array.isArray(parsed.phaseGrowthOpportunities)) {
        phaseGrowthOpportunities = (
          parsed.phaseGrowthOpportunities as PhaseGrowthOpportunity[]
        ).sort((a, b) => severityRank(a.impact) - severityRank(b.impact));
      }
    }

    const [skillMode] = await getDb()
      .select({ mode: skills.selfHealingMode })
      .from(skills)
      .where(eq(skills.id, skillId));
    const mode = skillMode?.mode ?? 'analysis_only';

    let finalStatus: 'completed' | 'awaiting_review' = 'completed';
    if (mode === 'analysis_and_fix' && fixPrompt) {
      finalStatus = 'awaiting_review';
    } else if (mode === 'fully_automatic' && fixPrompt) {
      finalStatus = 'awaiting_review';
    }

    log.push({
      kind: 'system',
      text: `Analysis ${finalStatus}. ${recommendations?.length ?? 0} recommendations generated.`,
    });

    await updateAnalysisCycle(userId, cycleId, {
      analysisResponse: fullResponse,
      fixPrompt,
      recommendations,
      currentStatus,
      growthOpportunities,
      phaseGrowthOpportunities,
      status: finalStatus,
      streamEntries: log.entries.length > 0 ? log.entries : null,
    });

    broadcast('skill_analysis_complete', { status: finalStatus });

    if (mode === 'fully_automatic' && fixPrompt) {
      await applySkillFix(
        userId,
        cycleId,
        skillId,
        fixPrompt,
        sourceId,
        resolvedModel,
      );
    }
  } catch (err) {
    log.push({ kind: 'system', text: `Analysis failed: ${String(err)}` });

    await markFailed(userId, cycleId, {
      streamEntries: log.entries.length > 0 ? log.entries : null,
    });
    broadcast('skill_analysis_failed', { error: String(err) });
  }
}

export async function applySkillFix(
  userId: string,
  cycleId: string,
  skillId: string,
  fixPrompt: string,
  sourceId?: string,
  model?: string,
): Promise<void> {
  const resolvedModel = sanitizeClaudeCliModel(model);
  const wss = getWsServer();
  const broadcast = createCycleBroadcaster(userId, { skillId, cycleId });

  const detail = await getSkillDetail(userId, skillId, sourceId);
  const skillCwd = detail
    ? resolveSkillProjectCwd(detail.skill.project, sourceId)
    : null;

  const { settingsPath, cleanup: cleanupSettings } =
    writePermissionHookSettings('agentwatch-hook-skill', cycleId);

  let registeredSessionId: string | null = null;
  let unsubscribe: (() => void) | undefined;

  try {
    await updateAnalysisCycle(userId, cycleId, { status: 'applying' });

    const externalDirs = skillCwd
      ? await resolveExternalSkillDirs(userId, skillId, skillCwd)
      : [];
    const wslDistro = getWslDistro(sourceId);

    // Only the user who started the cycle may answer its approvals (ADR-0009).
    unsubscribe = wss?.onClientMessage((msg, fromUserId) => {
      if (
        fromUserId === userId &&
        msg.type === 'permission_response' &&
        msg.cycleId === cycleId
      ) {
        resolveApproval(msg.requestId, msg.approved);
      }
    });

    function handleStreamEvent(event: Record<string, unknown>) {
      if (
        event.type === 'system' &&
        typeof event.session_id === 'string' &&
        !registeredSessionId
      ) {
        registeredSessionId = event.session_id as string;
        registerActiveCycle(registeredSessionId, cycleId, userId);
      }

      const resolvedActualModel = extractResolvedModel(event);
      const cliSessionId = extractCliSessionId(event);
      if (resolvedActualModel || cliSessionId) {
        updateInBackground(userId, cycleId, {
          model: resolvedActualModel,
          cliSessionId,
        });
      }

      broadcast('skill_analysis_stream_event', { event });
    }

    // Grant Edit/Write access to the skill's real definition directory when it
    // lives outside skillCwd — otherwise the workspace-boundary check blocks
    // the edit even after the user approves it via the browser hook.
    const { cancelled } = await runClaudeCliOneShot({
      prompt: fixPrompt,
      cwd: skillCwd || undefined,
      model: resolvedModel,
      permission: { mode: 'hook', settingsPath },
      externalDirs,
      wslDistro,
      onEvent: handleStreamEvent,
      jobId: cycleId,
    });

    if (cancelled) {
      await updateAnalysisCycle(userId, cycleId, { status: 'cancelled' });
      broadcast('skill_analysis_failed', {
        error: 'Stopped by user',
        cancelled: true,
      });
      return;
    }

    await getDb()
      .update(skills)
      .set({ version: sql`${skills.version} + 1`, updatedAt: Date.now() })
      .where(eq(skills.id, skillId));

    await updateAnalysisCycle(userId, cycleId, { status: 'completed' });
    broadcast('skill_analysis_complete', { status: 'completed' });
  } catch (err) {
    await markFailed(userId, cycleId);
    broadcast('skill_analysis_failed', { error: String(err) });
  } finally {
    unsubscribe?.();
    if (registeredSessionId) unregisterActiveCycle(registeredSessionId);
    cleanupSettings();
  }
}

export async function triggerAutoAnalysis(
  userId: string,
  skillId: string,
  sourceId?: string,
): Promise<void> {
  if (!(await checkSelfHealingThreshold(userId, skillId))) return;

  const detail = await getSkillDetail(userId, skillId, sourceId);
  if (!detail) return;

  const prompt =
    (await generatePromptPreview(userId, skillId, sourceId)) ??
    generateAnalysisPrompt(detail.skill, detail);

  const sessionIds = [
    ...new Set(detail.recentExecutions.map((e) => e.sessionId)),
  ];
  const feedbackIds = await listSkillFeedbackIds(userId, skillId);

  const cycle = await createAnalysisCycle(
    userId,
    skillId,
    'auto_threshold',
    prompt,
    sessionIds,
    feedbackIds,
  );
  if (!cycle) return;

  setImmediate(() => {
    runSkillAnalysis(userId, cycle.id, skillId, undefined, sourceId).catch(
      (err) => {
        console.error('Auto skill analysis failed:', err);
      },
    );
  });
}
