// Runs an improvement cycle: resumes the original Claude Code session with the
// improvement prompt, relays Edit/Write approvals to the browser, records the
// stream log and the files it changed. Moved from the improvements route.

import { getDb } from '@/lib/db/client';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { conversations } from '@/lib/db/schema/sessions';
import { getSessionFilePath } from '@/lib/services/session-ingester';
import { getWslDistro } from '@/lib/sources';
import { getWsServer } from '@/lib/websocket/ws-server';
import { randomUUID } from 'crypto';
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import {
  registerActiveCycle,
  unregisterActiveCycle,
  resolveApproval,
  waitForApproval,
} from '@/lib/hooks/permission-state';
import { applyEditLocally, isNativePermissionBlock } from './direct-edit-apply';
import { readCwdFromJsonl } from '@/lib/parser/session-cwd';
import {
  spawnClaudeCli,
  writeUserTurn,
  attachStreamJsonParser,
  waitForClaudeExit,
  writePermissionHookSettings,
} from '@/lib/services/claude-cli';
import { translateStreamEvent, createStreamLogger } from '@/lib/stream-entries';
import { createCycleBroadcaster } from '@/lib/services/cli-stream-log';
import { sanitizeClaudeCliModel } from '@/lib/claude-models';
import {
  registerJob,
  unregisterJob,
  isJobCancelled,
} from '@/lib/services/job-control';
import {
  failImprovementCycle,
  finishImprovementCycle,
} from './improvement-cycles';

// ── Git diff capture ──────────────────────────────────────────────────────────

export interface ParsedFileDiff {
  filePath: string;
  isNew: boolean;
  isDeleted: boolean;
  additions: number;
  deletions: number;
  diff: string;
}

export function parseUnifiedDiff(diffText: string): ParsedFileDiff[] {
  const files: ParsedFileDiff[] = [];
  const sections = diffText.split(/^(?=diff --git )/m).filter(Boolean);

  for (const section of sections) {
    const headerMatch = section.match(/^diff --git a\/.+ b\/(.+)$/m);
    if (!headerMatch) continue;

    const filePath = headerMatch[1].trim();
    const isNew = /^new file mode/m.test(section);
    const isDeleted = /^deleted file mode/m.test(section);

    let additions = 0;
    let deletions = 0;
    for (const line of section.split('\n')) {
      if (line.startsWith('+') && !line.startsWith('+++')) additions++;
      if (line.startsWith('-') && !line.startsWith('---')) deletions++;
    }

    // Extract hunk content only (from @@ onwards) — cap at 20k chars
    const hunkStart = section.indexOf('\n@@');
    const diff =
      hunkStart >= 0
        ? section.slice(hunkStart + 1, hunkStart + 1 + 20_000)
        : '';

    files.push({ filePath, isNew, isDeleted, additions, deletions, diff });
  }

  return files;
}

export function captureFileChanges(
  projectCwd: string,
): import('@/types/feedback').FileChange[] {
  const changes: import('@/types/feedback').FileChange[] = [];

  try {
    // Unstaged changes to tracked files
    const diffOutput = execSync('git diff -U3', {
      cwd: projectCwd,
      shell: 'cmd.exe',
      timeout: 10_000,
    }).toString('utf8');
    for (const f of parseUnifiedDiff(diffOutput)) {
      changes.push({
        filePath: f.filePath,
        type: f.isNew ? 'create' : f.isDeleted ? 'delete' : 'modify',
        additions: f.additions,
        deletions: f.deletions,
        diff: f.diff,
      });
    }

    // Staged changes (index vs HEAD)
    const stagedDiff = execSync('git diff --cached -U3', {
      cwd: projectCwd,
      shell: 'cmd.exe',
      timeout: 10_000,
    }).toString('utf8');
    const seen = new Set(changes.map((c) => c.filePath));
    for (const f of parseUnifiedDiff(stagedDiff)) {
      if (seen.has(f.filePath)) continue;
      changes.push({
        filePath: f.filePath,
        type: f.isNew ? 'create' : f.isDeleted ? 'delete' : 'modify',
        additions: f.additions,
        deletions: f.deletions,
        diff: f.diff,
      });
    }

    // New untracked files not in git yet
    const untrackedRaw = execSync('git ls-files --others --exclude-standard', {
      cwd: projectCwd,
      shell: 'cmd.exe',
      timeout: 5_000,
    }).toString('utf8');
    for (const rel of untrackedRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)) {
      try {
        const abs = path.join(projectCwd, rel);
        const content = fs.readFileSync(abs, 'utf8');
        const lines = content.split('\n');
        const diff =
          `@@ -0,0 +1,${lines.length} @@\n` +
          lines.map((l) => `+${l}`).join('\n');
        changes.push({
          filePath: rel,
          type: 'create',
          additions: lines.length,
          deletions: 0,
          diff: diff.slice(0, 20_000),
        });
      } catch {
        /* skip unreadable */
      }
    }
  } catch {
    /* not a git repo or git not available — non-fatal */
  }

  return changes;
}

// ── Stream-JSON runner ───────────────────────────────────────────────────────

// The session's own JSONL transcript records the real working directory
// Claude Code was run from (the "cwd" field on its first line) — read that
// directly rather than guessing the project's location from its Claude
// Code slug, which breaks for any project outside the user's home directory.
export async function resolveProjectCwd(
  userId: string,
  sessionId: string,
): Promise<string> {
  const filePath = await getSessionFilePath(userId, sessionId);
  if (filePath && fs.existsSync(filePath)) {
    const cwd = readCwdFromJsonl(filePath);
    if (cwd) return cwd;
  }
  return process.cwd();
}

type WslCtx = { distro: string; wslCwd: string };

// A session indexed from a WSL source has to run `claude` inside that
// distro, from the working directory its own transcript records.
async function resolveWslContext(
  userId: string,
  sessionId: string,
): Promise<WslCtx | undefined> {
  const [conv] = await getDb()
    .select({
      sourceId: conversations.sourceId,
      filePath: conversations.filePath,
    })
    .from(conversations)
    .where(sessionOwnedBy(userId, sessionId));
  const distro = conv ? getWslDistro(conv.sourceId) : null;
  if (!conv || !distro) return undefined;
  // The cwd is optional: without it, claude starts in the home directory.
  return { distro, wslCwd: readCwdFromJsonl(conv.filePath) ?? '~' };
}

// The runner works long after the request that started it has returned, so
// there is no caller to report to: log a failed write rather than let it
// become an unhandled rejection that stops the server.
async function recordFailure(userId: string, cycleId: string, error: string) {
  await failImprovementCycle(userId, cycleId, error).catch((writeErr) =>
    console.error(
      `Could not record the failure of improvement cycle ${cycleId}:`,
      writeErr,
    ),
  );
}

export async function runClaudeResumeAsync(
  userId: string,
  cycleId: string,
  sessionId: string,
  prompt: string,
  resolvedProjectCwd?: string,
  externalSkillDirs: string[] = [],
  skipPermissions = false,
  model?: string,
) {
  const resolvedModel = sanitizeClaudeCliModel(model);
  const wss = getWsServer();

  const broadcast = createCycleBroadcaster(userId, { sessionId, cycleId });

  let wslCtx: WslCtx | undefined;
  let projectCwd: string;
  try {
    wslCtx = await resolveWslContext(userId, sessionId);
    projectCwd =
      resolvedProjectCwd ?? (await resolveProjectCwd(userId, sessionId));
  } catch (err) {
    await recordFailure(userId, cycleId, String(err));
    broadcast('improvement_failed', { error: String(err) });
    return;
  }

  // Snapshot the working tree before Claude runs so rewind can restore it.
  // Skip for WSL sessions (cmd.exe can't run git in WSL cwd) and when the
  // cwd fell back to process.cwd() — that would stash AgentWatch's own files.
  const appCwd = process.cwd();
  if (!wslCtx && path.resolve(projectCwd) !== path.resolve(appCwd)) {
    try {
      execSync(
        `git stash push --include-untracked -m "agentwatch-pre-${cycleId}"`,
        {
          cwd: projectCwd,
          shell: 'cmd.exe',
          stdio: 'pipe',
        },
      );
    } catch {
      /* not a git repo, or nothing to stash — non-fatal */
    }
  }

  const responseChunks: string[] = [];
  const log = createStreamLogger('s');

  // In skip-permissions mode there's no PreToolUse hook to wire up — Claude
  // runs with --dangerously-skip-permissions and never calls out for approval.
  let cleanupSettings: () => void = () => {};
  let settingsPath: string | undefined;
  if (!skipPermissions) {
    const hookSettings = writePermissionHookSettings(
      'agentwatch-hook',
      cycleId,
    );
    settingsPath = hookSettings.settingsPath;
    cleanupSettings = hookSettings.cleanup;
    // Register this cycle so the hook endpoint knows which session is active
    registerActiveCycle(sessionId, cycleId, userId);
  }

  try {
    broadcast('improvement_started', {});

    // WSL session: route through wsl -d <distro> --cd <wslCwd> so claude can
    // access its own session data — projectCwd may have fallen back to this
    // server's own cwd here, since resolveProjectCwd's fs.existsSync guard
    // can't stat a native WSL path from a Windows-side process. wslCtx.wslCwd
    // was read directly from the WSL session's own JSONL instead.
    const child = spawnClaudeCli({
      resumeSessionId: sessionId,
      cwd: wslCtx ? wslCtx.wslCwd : projectCwd,
      wslDistro: wslCtx?.distro ?? null,
      model: resolvedModel,
      permission: skipPermissions
        ? { mode: 'skipPermissions' }
        : { mode: 'hook', settingsPath: settingsPath! },
      // Grant Read access to external skill/agent directories.
      externalDirs: externalSkillDirs,
    });
    registerJob(cycleId, child);

    writeUserTurn(child, prompt);

    // Route browser approval responses to the shared permission state; only
    // the user who started the cycle may answer (ADR-0009).
    const unsubscribe = wss?.onClientMessage((msg, fromUserId) => {
      if (
        fromUserId === userId &&
        msg.type === 'permission_response' &&
        msg.cycleId === cycleId
      ) {
        resolveApproval(msg.requestId, msg.approved);
      }
    });

    // Edit/Write calls that Claude Code natively refuses (e.g. "sensitive
    // file" paths under .claude/) never reach the PreToolUse hook — Claude
    // denies them before the hook is consulted. We track each Edit/Write
    // tool_use here so that if its tool_result comes back as this kind of
    // native denial, we can offer the same browser approval card and, if
    // approved, write the change to disk ourselves.
    const pendingToolCalls = new Map<
      string,
      { name: string; input: Record<string, unknown> }
    >();
    const directApplyOutcomes: Array<{
      file: string;
      applied: boolean;
      reason?: string;
    }> = [];
    // Claude sometimes emits more than one tool_use for what is content-wise
    // the same edit (e.g. a duplicated parallel tool call) — each gets its
    // own toolUseId, so without this they'd each independently trigger
    // handleBlockedEdit and show the user two approval cards for one change.
    // Keyed by the edit's actual content, not toolUseId, so duplicates reuse
    // the first request's outcome instead of prompting again.
    const blockedEditResults = new Map<
      string,
      Promise<{ applied: boolean; reason?: string }>
    >();
    let directApplyInFlight = 0;
    let turnEnded = false;

    function maybeFinishTurn() {
      if (!turnEnded || directApplyInFlight > 0) return;
      turnEnded = false;

      if (directApplyOutcomes.length === 0) {
        child.stdin.end();
        return;
      }

      // Duplicate tool_use calls resolved to the same outcome (see
      // blockedEditResults above) — collapse them so the continuation
      // message doesn't repeat the same line per duplicate call.
      const outcomes = directApplyOutcomes.splice(0);
      const seenOutcomes = new Set<string>();
      const dedupedOutcomes = outcomes.filter((o) => {
        const key = `${o.file}::${o.applied}::${o.reason ?? ''}`;
        if (seenOutcomes.has(key)) return false;
        seenOutcomes.add(key);
        return true;
      });

      const lines = dedupedOutcomes.map((o) =>
        o.applied
          ? `- Applied directly to ${o.file} — Claude Code's Edit tool can't write this file, so AgentWatch wrote your approved change to disk outside the tool.`
          : `- NOT applied to ${o.file}${o.reason ? ` (${o.reason})` : ''}`,
      );
      const continuation = [
        "The following Edit/Write attempts were blocked by Claude Code's own tool restrictions and were resolved outside the Edit tool after user review in AgentWatch:",
        '',
        ...lines,
        '',
        'Continue your task accordingly. Treat files marked "Applied directly" as already containing your intended change — do not re-attempt editing them with the same content.',
      ].join('\n');

      const msg = JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [{ type: 'text', text: continuation }],
        },
      });
      child.stdin.write(msg + '\n', 'utf8');
    }

    async function handleBlockedEdit(
      name: string,
      input: Record<string, unknown>,
    ) {
      const filePath = String(input.file_path ?? 'unknown file');
      const dedupeKey = JSON.stringify([
        name,
        filePath,
        input.old_string ?? input.content ?? '',
        input.new_string ?? '',
      ]);

      let resultPromise = blockedEditResults.get(dedupeKey);
      if (!resultPromise) {
        resultPromise = (async (): Promise<{
          applied: boolean;
          reason?: string;
        }> => {
          let approved: boolean;

          if (skipPermissions) {
            // Skip mode is meant to be fully autonomous — a native "sensitive
            // file" block isn't the interactive permission system, so it
            // still needs this path, but it shouldn't stop and ask either.
            approved = true;
          } else {
            const requestId = randomUUID();
            broadcast('improvement_permission_request', {
              requestId,
              toolName: name,
              toolInput: input,
            });
            const result = await waitForApproval(requestId);
            approved = result.approved;
            broadcast('improvement_permission_resolved', {
              requestId,
              approved: result.approved,
              expired: result.expired,
            });
          }

          if (!approved) return { applied: false, reason: 'denied by user' };
          const applyResult = applyEditLocally(name, input, projectCwd);
          return { applied: applyResult.ok, reason: applyResult.error };
        })();
        blockedEditResults.set(dedupeKey, resultPromise);
      }

      const { applied, reason } = await resultPromise;
      directApplyOutcomes.push({ file: filePath, applied, reason });
    }

    function handleStreamEvent(event: Record<string, unknown>) {
      broadcast('improvement_stream_event', { event });

      const eventType = event.type as string;

      for (const entry of translateStreamEvent(event)) {
        log.push(entry);

        if (entry.kind === 'text' && entry.text) {
          responseChunks.push(entry.text);
        }

        if (
          entry.kind === 'tool_use' &&
          entry.toolUseId &&
          (entry.toolName === 'Edit' || entry.toolName === 'Write')
        ) {
          pendingToolCalls.set(entry.toolUseId, {
            name: entry.toolName,
            input: entry.toolInput ?? {},
          });
        }

        if (entry.kind === 'tool_result' && entry.toolUseId) {
          const call = pendingToolCalls.get(entry.toolUseId);
          if (call) {
            pendingToolCalls.delete(entry.toolUseId);
            if (entry.isError && isNativePermissionBlock(entry.content ?? '')) {
              directApplyInFlight++;
              handleBlockedEdit(call.name, call.input).finally(() => {
                directApplyInFlight--;
                maybeFinishTurn();
              });
            }
          }
        }
      }

      if (eventType === 'result') {
        turnEnded = true;
        maybeFinishTurn();
      }
    }

    const { flushRemaining, getStderr } = attachStreamJsonParser(
      child,
      handleStreamEvent,
    );

    const { exitCode, spawnError } = await waitForClaudeExit(child);

    flushRemaining();
    const stderr = getStderr();

    if (unsubscribe) unsubscribe();

    const cancelled = isJobCancelled(cycleId);
    const fileChanges = captureFileChanges(projectCwd);
    const fullResponse = responseChunks.join('');

    let status: string;
    let response: string;

    if (cancelled) {
      status = 'cancelled';
      response = fullResponse || 'Stopped by user.';
    } else if (exitCode === 0 && fullResponse) {
      status = 'completed';
      response = fullResponse;
    } else {
      status = exitCode === 0 && !fullResponse ? 'completed' : 'failed';
      const parts: string[] = [];
      if (spawnError)
        parts.push(`Spawn error: ${(spawnError as Error).message}`);
      if (stderr) parts.push(`Stderr:\n${stderr}`);
      if (fullResponse) parts.push(fullResponse);
      response =
        parts.length > 0
          ? parts.join('\n\n')
          : `Process exited with code ${exitCode}`;
    }

    await finishImprovementCycle(userId, cycleId, {
      response,
      status,
      fileChanges,
      streamEntries: log.entries,
    });

    if (cancelled) {
      broadcast('improvement_failed', {
        error: 'Stopped by user',
        cancelled: true,
      });
    } else {
      broadcast('improvement_complete', { status, response, fileChanges });
    }
  } catch (err) {
    const errMsg = String(err);
    await recordFailure(userId, cycleId, errMsg);
    broadcast('improvement_failed', { error: errMsg });
  } finally {
    unregisterJob(cycleId);
    unregisterActiveCycle(sessionId);
    cleanupSettings();
  }
}
