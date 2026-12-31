import path from 'path';
import { getDatabase } from '@/lib/db/database';
import { getWsServer } from '@/lib/websocket/ws-server';
import type {
  AnalysisRecommendation,
  SkillGrowthOpportunity,
  PhaseGrowthOpportunity,
} from '@/types/skills';
import { getSkillDetail, checkSelfHealingThreshold } from './skill-registry';
import {
  getNextCycleNumber,
  createAnalysisCycle,
  updateAnalysisCycle,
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

export async function runSkillAnalysis(
  cycleId: string,
  skillId: string,
  customPrompt?: string,
  sourceId?: string,
  model?: string,
): Promise<void> {
  const db = getDatabase(sourceId);
  const resolvedModel = sanitizeClaudeCliModel(model);

  const broadcast = createCycleBroadcaster({ skillId, cycleId });
  const log = createStreamLogger('sa');

  try {
    broadcast('skill_analysis_started', {});

    const detail = await getSkillDetail(skillId, sourceId);
    if (!detail) {
      updateAnalysisCycle(cycleId, { status: 'failed' }, sourceId);
      broadcast('skill_analysis_failed', { error: 'Skill not found' });
      return;
    }

    const skillCwd = resolveSkillProjectCwd(detail.skill.project, sourceId);

    log.push({
      kind: 'system',
      text: `Starting skill analysis for "${detail.skill.name}" (${detail.skill.project})${skillCwd ? ` in ${skillCwd}` : ''}...`,
    });

    const externalDirs = skillCwd
      ? resolveExternalSkillDirs(skillId, skillCwd, sourceId)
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
        updateAnalysisCycle(
          cycleId,
          { model: resolvedActualModel, cliSessionId },
          sourceId,
        );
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
      updateAnalysisCycle(
        cycleId,
        {
          status: 'cancelled',
          analysisResponse: responseText || null,
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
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
      updateAnalysisCycle(
        cycleId,
        {
          status: 'failed',
          analysisResponse: responseText || null,
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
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

    const skillMode = db
      .prepare('SELECT self_healing_mode FROM skills WHERE id = ?')
      .get(skillId) as { self_healing_mode: string } | undefined;
    const mode = skillMode?.self_healing_mode ?? 'analysis_only';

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

    updateAnalysisCycle(
      cycleId,
      {
        analysisResponse: fullResponse,
        fixPrompt,
        recommendations,
        currentStatus,
        growthOpportunities,
        phaseGrowthOpportunities,
        status: finalStatus,
        streamEntries: log.entries.length > 0 ? log.entries : null,
      },
      sourceId,
    );

    broadcast('skill_analysis_complete', { status: finalStatus });

    if (mode === 'fully_automatic' && fixPrompt) {
      await applySkillFix(cycleId, skillId, fixPrompt, sourceId, resolvedModel);
    }
  } catch (err) {
    log.push({ kind: 'system', text: `Analysis failed: ${String(err)}` });

    try {
      updateAnalysisCycle(
        cycleId,
        {
          status: 'failed',
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
    } catch (updateErr) {
      try {
        getDatabase(sourceId)
          .prepare(
            'UPDATE skill_analysis_cycles SET status = ?, completed_at = ? WHERE id = ?',
          )
          .run('failed', Date.now(), cycleId);
      } catch {
        /* best effort */
      }
      console.error('Failed to update analysis cycle:', updateErr);
    }
    broadcast('skill_analysis_failed', { error: String(err) });
  }
}

export async function applySkillFix(
  cycleId: string,
  skillId: string,
  fixPrompt: string,
  sourceId?: string,
  model?: string,
): Promise<void> {
  const resolvedModel = sanitizeClaudeCliModel(model);
  const wss = getWsServer();
  const broadcast = createCycleBroadcaster({ skillId, cycleId });

  const detail = await getSkillDetail(skillId, sourceId);
  const skillCwd = detail
    ? resolveSkillProjectCwd(detail.skill.project, sourceId)
    : null;

  const { settingsPath, cleanup: cleanupSettings } =
    writePermissionHookSettings('agentwatch-hook-skill', cycleId);

  let registeredSessionId: string | null = null;
  let unsubscribe: (() => void) | undefined;

  try {
    updateAnalysisCycle(cycleId, { status: 'applying' }, sourceId);

    const externalDirs = skillCwd
      ? resolveExternalSkillDirs(skillId, skillCwd, sourceId)
      : [];
    const wslDistro = getWslDistro(sourceId);

    unsubscribe = wss?.onClientMessage((msg: Record<string, unknown>) => {
      if (msg.type === 'permission_response' && msg.cycleId === cycleId) {
        resolveApproval(msg.requestId as string, msg.approved as boolean);
      }
    });

    function handleStreamEvent(event: Record<string, unknown>) {
      if (
        event.type === 'system' &&
        typeof event.session_id === 'string' &&
        !registeredSessionId
      ) {
        registeredSessionId = event.session_id as string;
        registerActiveCycle(registeredSessionId, cycleId);
      }

      const resolvedActualModel = extractResolvedModel(event);
      const cliSessionId = extractCliSessionId(event);
      if (resolvedActualModel || cliSessionId) {
        updateAnalysisCycle(
          cycleId,
          { model: resolvedActualModel, cliSessionId },
          sourceId,
        );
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
      updateAnalysisCycle(cycleId, { status: 'cancelled' }, sourceId);
      broadcast('skill_analysis_failed', {
        error: 'Stopped by user',
        cancelled: true,
      });
      return;
    }

    const db = getDatabase(sourceId);
    db.prepare(
      'UPDATE skills SET version = version + 1, updated_at = ? WHERE id = ?',
    ).run(Date.now(), skillId);

    updateAnalysisCycle(cycleId, { status: 'completed' }, sourceId);
    broadcast('skill_analysis_complete', { status: 'completed' });
  } catch (err) {
    updateAnalysisCycle(cycleId, { status: 'failed' }, sourceId);
    broadcast('skill_analysis_failed', { error: String(err) });
  } finally {
    unsubscribe?.();
    if (registeredSessionId) unregisterActiveCycle(registeredSessionId);
    cleanupSettings();
  }
}

export async function triggerAutoAnalysis(
  skillId: string,
  sourceId?: string,
): Promise<void> {
  if (!checkSelfHealingThreshold(skillId, sourceId)) return;

  const detail = await getSkillDetail(skillId, sourceId);
  if (!detail) return;

  const cycleNumber = getNextCycleNumber(skillId, sourceId);
  const prompt =
    (await generatePromptPreview(skillId, sourceId)) ??
    generateAnalysisPrompt(detail.skill, detail);

  const sessionIds = [
    ...new Set(detail.recentExecutions.map((e) => e.sessionId)),
  ];
  const feedbackIds: string[] = [];

  const db = getDatabase(sourceId);
  const fbRows = db
    .prepare(
      `
    SELECT fi.id FROM feedback_items fi
    INNER JOIN skill_executions se ON fi.session_id = se.session_id AND fi.agent_id = se.agent_id
    WHERE se.skill_id = ?
  `,
    )
    .all(skillId) as Array<{ id: string }>;
  feedbackIds.push(...fbRows.map((r) => r.id));

  const cycle = createAnalysisCycle(
    skillId,
    cycleNumber,
    'auto_threshold',
    prompt,
    sessionIds,
    feedbackIds,
    sourceId,
  );

  setImmediate(() => {
    runSkillAnalysis(cycle.id, skillId, undefined, sourceId).catch((err) => {
      console.error('Auto skill analysis failed:', err);
    });
  });
}
