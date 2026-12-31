import { NextRequest, NextResponse } from 'next/server';
import { getWsServer } from '@/lib/websocket/ws-server';
import { execSync } from 'child_process';
import fs from 'fs';
import { generateImprovementPrompt } from '@/features/feedback/server/improvement-prompt';
import { findExternalSkillDirsFromSession } from '@/lib/services/external-dirs';
import { cancelJob } from '@/lib/services/job-control';
import { getSessionFilePath } from '@/lib/services/session-ingester';
import { listFeedbackItems } from '@/features/feedback/server/feedback-items';
import {
  countCyclesToRewind,
  deleteImprovementCycle,
  deleteRewoundCycles,
  getImprovementCycle,
  hasApplyingCycle,
  listImprovementCycles,
  markCyclesRewound,
  startImprovementCycle,
} from '@/features/feedback/server/improvement-cycles';
import {
  resolveProjectCwd,
  runClaudeResumeAsync,
} from '@/features/feedback/server/improvement-runner';
import { withUser } from '@/lib/auth/current-user';
import { ownsSession } from '@/lib/db/ownership';

const CYCLE_RUNNING_ERROR =
  'An improvement cycle is already running for this session. Wait for it to finish before starting another.';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;
      return NextResponse.json({
        cycles: await listImprovementCycles(user.id, sessionId),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const POST = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;

      if (!(await ownsSession(user.id, sessionId))) {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }

      const items = await listFeedbackItems(user.id, sessionId);

      if (items.length === 0) {
        return NextResponse.json(
          { error: 'No feedback items to apply' },
          { status: 400 },
        );
      }

      // The improvement loop streams progress and delivers edit-approval prompts
      // over WebSocket. Without it the cycle would spawn Claude, hit denied edits,
      // and block waiting for approvals that can never arrive — hanging forever in
      // "applying". Fail fast with a clear message instead. (This is the case when
      // the app is started with `npm run dev` rather than `npm run dev:server`.)
      if (!getWsServer()) {
        return NextResponse.json(
          {
            error:
              'WebSocket server is not running, so live streaming and edit approvals cannot be delivered. Start the app with "npm run dev:server" (not "npm run dev"), then try again.',
          },
          { status: 503 },
        );
      }

      // Hard guard against a second cycle starting (or a rewind running) while
      // one is still applying — the pre-run `git stash` snapshots the whole
      // working tree, so an overlapping cycle would stash away (and appear to
      // silently discard) the first cycle's not-yet-committed edits.
      if (await hasApplyingCycle(user.id, sessionId)) {
        return NextResponse.json(
          { error: CYCLE_RUNNING_ERROR },
          { status: 409 },
        );
      }

      const rewindCycleId = req.nextUrl.searchParams.get('rewind');
      if (rewindCycleId) {
        const targetCycle = await getImprovementCycle(
          user.id,
          sessionId,
          rewindCycleId,
        );

        if (!targetCycle)
          return NextResponse.json(
            { error: 'Cycle not found' },
            { status: 404 },
          );

        const cyclesToRewind = await countCyclesToRewind(
          user.id,
          sessionId,
          targetCycle.cycleNumber,
        );

        if (cyclesToRewind === 0) {
          return NextResponse.json(
            { error: 'All cycles from this point are already rewound' },
            { status: 400 },
          );
        }

        // Resolve the project working directory (same logic as apply)
        const projectCwd = await resolveProjectCwd(user.id, sessionId);

        // Delegate to Claude Code's built-in /rewind for each cycle.
        // Each improvement cycle adds exactly one conversation turn, so one
        // /rewind call per cycle removes it — including the file changes it made.
        for (let i = 0; i < cyclesToRewind; i++) {
          try {
            execSync(
              `claude --resume ${sessionId} -p "/rewind" --dangerously-skip-permissions`,
              { cwd: projectCwd, shell: 'cmd.exe', stdio: 'pipe' },
            );
          } catch (e) {
            return NextResponse.json(
              {
                error: `Claude Code /rewind failed on turn ${i + 1}/${cyclesToRewind}: ${String(e)}`,
              },
              { status: 500 },
            );
          }
        }

        // Restore any pre-cycle uncommitted changes that AgentWatch stashed before
        // the cycle ran. Claude Code's /rewind handles reverting its own file edits;
        // this stash pop restores whatever was already in the working tree beforehand.
        try {
          const stashList = execSync('git stash list', {
            cwd: projectCwd,
            shell: 'cmd.exe',
          }).toString('utf8');
          const line = stashList
            .split('\n')
            .find((l) => l.includes(`agentwatch-pre-${rewindCycleId}`));
          if (line) {
            const ref = line.split(':')[0].trim(); // e.g. "stash@{2}"
            execSync(`git stash pop ${ref}`, {
              cwd: projectCwd,
              shell: 'cmd.exe',
              stdio: 'pipe',
            });
          }
        } catch {
          /* non-fatal — stash may not exist if working tree was clean before the cycle */
        }

        // Mark this cycle and all later ones as rewound
        await markCyclesRewound(user.id, sessionId, targetCycle.cycleNumber);

        return NextResponse.json({ ok: true, rewoundCycles: cyclesToRewind });
      }

      // Allow an optional custom prompt and permission mode from the client
      let body: {
        customPrompt?: string;
        skipPermissions?: boolean;
        model?: string;
      } = {};
      try {
        body = await req.json();
      } catch {
        /* no body is fine */
      }
      const skipPermissions = body.skipPermissions === true;

      // Query the JSONL path once — used for snapshot size and external skill detection
      const jsonlPath = await getSessionFilePath(user.id, sessionId);

      let snapshotSize = 0;
      try {
        if (jsonlPath && fs.existsSync(jsonlPath)) {
          snapshotSize = fs.statSync(jsonlPath).size;
        }
      } catch {
        /* non-fatal */
      }

      const projectCwd = await resolveProjectCwd(user.id, sessionId);
      const externalSkillDirs = jsonlPath
        ? findExternalSkillDirsFromSession(jsonlPath, projectCwd)
        : [];
      const prompt =
        body.customPrompt?.trim() ||
        generateImprovementPrompt(sessionId, items);

      const cycle = await startImprovementCycle(user.id, sessionId, {
        feedbackIds: items.map((i) => i.id),
        prompt,
        snapshotSize: snapshotSize || null,
        permissionMode: skipPermissions ? 'skip' : 'approve',
      });
      // Another request started a cycle while this one was preparing.
      if (!cycle) {
        return NextResponse.json(
          { error: CYCLE_RUNNING_ERROR },
          { status: 409 },
        );
      }

      // Fire-and-forget — client polls GET or listens via WebSocket. The runner
      // records its own failures; this catch only keeps an unexpected error
      // from becoming an unhandled rejection.
      setImmediate(() => {
        runClaudeResumeAsync(
          user.id,
          cycle.id,
          sessionId,
          prompt,
          projectCwd,
          externalSkillDirs,
          skipPermissions,
          body.model,
        ).catch((err) => {
          console.error('Improvement cycle failed:', err);
        });
      });

      return NextResponse.json(cycle, { status: 201 });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const PATCH = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;

      let body: { cycleId?: string; action?: string } = {};
      try {
        body = await req.json();
      } catch {
        /* no body */
      }

      if (body.action !== 'cancel' || !body.cycleId) {
        return NextResponse.json(
          { error: 'Expected { action: "cancel", cycleId }' },
          { status: 400 },
        );
      }

      const cycle = await getImprovementCycle(user.id, sessionId, body.cycleId);
      if (!cycle)
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });

      if (cycle.status !== 'applying') {
        return NextResponse.json(
          { error: 'Cycle is not running' },
          { status: 400 },
        );
      }

      const killed = cancelJob(body.cycleId);
      if (!killed) {
        return NextResponse.json(
          {
            error:
              'No running process found for this cycle — it may have just finished',
          },
          { status: 409 },
        );
      }

      return NextResponse.json({ ok: true, status: 'cancelling' });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const DELETE = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;

      if (req.nextUrl.searchParams.get('clearRewound') === 'true') {
        await deleteRewoundCycles(user.id, sessionId);
        return NextResponse.json({ ok: true });
      }

      const cycleId = req.nextUrl.searchParams.get('cycleId');
      if (!cycleId)
        return NextResponse.json({ error: 'Missing cycleId' }, { status: 400 });

      if (!(await deleteImprovementCycle(user.id, sessionId, cycleId)))
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });

      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
