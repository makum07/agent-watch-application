import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { getWsServer } from '@/lib/websocket/ws-server';
import { randomUUID } from 'crypto';
import { execSync } from 'child_process';
import fs from 'fs';
import { generateImprovementPrompt } from '@/features/feedback/server/improvement-prompt';
import { findExternalSkillDirsFromSession } from '@/lib/services/external-dirs';
import { cancelJob } from '@/lib/services/job-control';
import {
  mapCycle,
  resolveProjectCwd,
  runClaudeResumeAsync,
} from '@/features/feedback/server/improvement-runner';
import type {
  DbFeedbackItem,
  DbCycle,
} from '@/features/feedback/server/improvement-runner';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const db = getDatabase();
    const cycles = db
      .prepare(
        `SELECT * FROM improvement_cycles WHERE session_id = ? ORDER BY created_at DESC`,
      )
      .all(sessionId) as DbCycle[];
    return NextResponse.json({ cycles: cycles.map(mapCycle) });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const db = getDatabase();

    const items = db
      .prepare(
        `SELECT * FROM feedback_items WHERE session_id = ? ORDER BY created_at ASC`,
      )
      .all(sessionId) as DbFeedbackItem[];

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
    const activeCycle = db
      .prepare(
        `SELECT id FROM improvement_cycles WHERE session_id = ? AND status = 'applying'`,
      )
      .get(sessionId) as { id: string } | undefined;
    if (activeCycle) {
      return NextResponse.json(
        {
          error:
            'An improvement cycle is already running for this session. Wait for it to finish before starting another.',
        },
        { status: 409 },
      );
    }

    const rewindCycleId = req.nextUrl.searchParams.get('rewind');
    if (rewindCycleId) {
      const targetCycle = db
        .prepare(
          `SELECT * FROM improvement_cycles WHERE id = ? AND session_id = ?`,
        )
        .get(rewindCycleId, sessionId) as DbCycle | undefined;

      if (!targetCycle)
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });

      // Count non-rewound cycles from the target cycle onward (inclusive).
      // Each improvement cycle adds exactly one conversation turn, so this is
      // also how many times we need to call /rewind.
      const { n: cyclesToRewind } = db
        .prepare(
          `
        SELECT COUNT(*) as n FROM improvement_cycles
        WHERE session_id = ? AND cycle_number >= ? AND status != 'rewound'
      `,
        )
        .get(sessionId, targetCycle.cycle_number) as { n: number };

      if (cyclesToRewind === 0) {
        return NextResponse.json(
          { error: 'All cycles from this point are already rewound' },
          { status: 400 },
        );
      }

      // Resolve the project working directory (same logic as apply)
      const projectCwd = resolveProjectCwd(db, sessionId);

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
      db.prepare(
        `
        UPDATE improvement_cycles SET status = 'rewound'
        WHERE session_id = ? AND cycle_number >= ?
      `,
      ).run(sessionId, targetCycle.cycle_number);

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

    const row = db
      .prepare(
        `SELECT MAX(cycle_number) as n FROM improvement_cycles WHERE session_id = ?`,
      )
      .get(sessionId) as { n: number | null };
    const cycleNumber = (row?.n ?? 0) + 1;

    // Query the JSONL path once — used for snapshot size, projectCwd, and external skill detection
    const conv = db
      .prepare('SELECT file_path FROM conversations WHERE id = ?')
      .get(sessionId) as { file_path: string } | undefined;
    const jsonlPath = conv?.file_path ?? null;

    let snapshotSize = 0;
    try {
      if (jsonlPath && fs.existsSync(jsonlPath)) {
        snapshotSize = fs.statSync(jsonlPath).size;
      }
    } catch {
      /* non-fatal */
    }

    const projectCwd = resolveProjectCwd(db, sessionId);
    const externalSkillDirs = jsonlPath
      ? findExternalSkillDirsFromSession(jsonlPath, projectCwd)
      : [];
    const prompt =
      body.customPrompt?.trim() || generateImprovementPrompt(sessionId, items);
    const cycleId = randomUUID();
    const now = Date.now();

    db.prepare(
      `
      INSERT INTO improvement_cycles
        (id, session_id, cycle_number, feedback_ids, generated_prompt, status, jsonl_snapshot_size, permission_mode, created_at)
      VALUES (?, ?, ?, ?, ?, 'applying', ?, ?, ?)
    `,
    ).run(
      cycleId,
      sessionId,
      cycleNumber,
      JSON.stringify(items.map((i) => i.id)),
      prompt,
      snapshotSize || null,
      skipPermissions ? 'skip' : 'approve',
      now,
    );

    // Fire-and-forget — client polls GET or listens via WebSocket
    setImmediate(() =>
      runClaudeResumeAsync(
        cycleId,
        sessionId,
        prompt,
        projectCwd,
        externalSkillDirs,
        skipPermissions,
        body.model,
      ),
    );

    const cycle = db
      .prepare(`SELECT * FROM improvement_cycles WHERE id = ?`)
      .get(cycleId) as DbCycle;
    return NextResponse.json(mapCycle(cycle), { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const db = getDatabase();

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

    const cycle = db
      .prepare(
        `SELECT status FROM improvement_cycles WHERE id = ? AND session_id = ?`,
      )
      .get(body.cycleId, sessionId) as { status: string } | undefined;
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
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const db = getDatabase();

    if (req.nextUrl.searchParams.get('clearRewound') === 'true') {
      db.prepare(
        `DELETE FROM improvement_cycles WHERE session_id = ? AND status = 'rewound'`,
      ).run(sessionId);
      return NextResponse.json({ ok: true });
    }

    const cycleId = req.nextUrl.searchParams.get('cycleId');
    if (!cycleId)
      return NextResponse.json({ error: 'Missing cycleId' }, { status: 400 });

    const result = db
      .prepare(`DELETE FROM improvement_cycles WHERE id = ? AND session_id = ?`)
      .run(cycleId, sessionId);
    if (result.changes === 0)
      return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
