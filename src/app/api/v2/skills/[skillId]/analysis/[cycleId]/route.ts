import { NextRequest, NextResponse } from 'next/server';
import {
  getAnalysisCycle,
  updateAnalysisCycle,
  deleteAnalysisCycle,
} from '@/features/skills/server/skill-analysis-cycles';
import { applySkillFix } from '@/features/skills/server/self-healing-controller';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';
import { cancelJob } from '@/lib/services/job-control';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ skillId: string; cycleId: string }> },
    user,
  ) => {
    try {
      const { skillId, cycleId } = await params;
      const cycle = await getAnalysisCycle(user.id, cycleId);
      if (!cycle || cycle.skillId !== skillId) {
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
      }
      return NextResponse.json(cycle);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const POST = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ skillId: string; cycleId: string }> },
    user,
  ) => {
    try {
      const { skillId, cycleId } = await params;
      const sourceId = await resolveSourceFromRequest(req);
      const cycle = await getAnalysisCycle(user.id, cycleId);

      if (!cycle || cycle.skillId !== skillId) {
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
      }

      if (cycle.status !== 'awaiting_review') {
        return NextResponse.json(
          { error: 'Cycle is not awaiting review' },
          { status: 400 },
        );
      }

      let fixPrompt = cycle.fixPrompt;
      let model: string | undefined;
      try {
        const body = await req.json();
        if (body.fixPrompt) fixPrompt = body.fixPrompt;
        model = body.model;
      } catch {
        // No body — use existing fix prompt
      }

      if (!fixPrompt) {
        return NextResponse.json(
          { error: 'No fix prompt available' },
          { status: 400 },
        );
      }

      await updateAnalysisCycle(user.id, cycleId, {
        fixPrompt,
        status: 'applying',
      });

      setImmediate(() => {
        applySkillFix(
          user.id,
          cycleId,
          skillId,
          fixPrompt!,
          sourceId,
          model,
        ).catch((err) => {
          console.error('Fix application failed:', err);
        });
      });

      return NextResponse.json({ status: 'applying' });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const PATCH = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ skillId: string; cycleId: string }> },
    user,
  ) => {
    try {
      const { skillId, cycleId } = await params;

      let action: string | undefined;
      try {
        const body = await req.json();
        action = body.action;
      } catch {
        /* no body */
      }

      if (action !== 'cancel') {
        return NextResponse.json(
          { error: 'Unsupported action' },
          { status: 400 },
        );
      }

      const cycle = await getAnalysisCycle(user.id, cycleId);
      if (!cycle || cycle.skillId !== skillId)
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });

      if (cycle.status !== 'analyzing' && cycle.status !== 'applying') {
        return NextResponse.json(
          { error: 'Cycle is not running' },
          { status: 400 },
        );
      }

      const killed = cancelJob(cycleId);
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
    _req: NextRequest,
    { params }: { params: Promise<{ skillId: string; cycleId: string }> },
    user,
  ) => {
    try {
      const { cycleId } = await params;
      if (!(await deleteAnalysisCycle(user.id, cycleId)))
        return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
