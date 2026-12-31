import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { ingestSession } from '@/lib/services/session-ingester';
import { resolveSessionSource } from '@/lib/api/resolve-source';
import { getWsServer } from '@/lib/websocket/ws-server';
import { generateExecutionAnalysisPrompt } from '@/features/execution-analysis/server/analysis-prompt';
import { runExecutionAnalysis } from '@/features/execution-analysis/server/analysis-runner';
import {
  buildPromptData,
  createAnalysisCycle,
  deleteAnalysisCycle,
  listAnalysisCycles,
} from '@/features/execution-analysis/server/analysis-cycles';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const sourceId = await resolveSessionSource(req, sessionId);
    const db = getDatabase(sourceId);

    const preview = req.nextUrl.searchParams.get('preview');
    if (preview === '1') {
      const session = await ingestSession(sessionId, sourceId);
      if (!session)
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );

      const promptData = await buildPromptData(
        sessionId,
        session,
        db,
        sourceId,
      );
      const prompt = generateExecutionAnalysisPrompt(promptData);
      return NextResponse.json({ prompt });
    }

    return NextResponse.json({ cycles: listAnalysisCycles(db, sessionId) });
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
    const sourceId = await resolveSessionSource(req, sessionId);
    const db = getDatabase(sourceId);

    const session = await ingestSession(sessionId, sourceId);
    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (!getWsServer()) {
      return NextResponse.json(
        {
          error:
            'WebSocket server is not running. Start with "npm run dev:server" to enable live streaming.',
        },
        { status: 503 },
      );
    }

    let customPrompt: string | undefined;
    let model: string | undefined;
    try {
      const body = await req.json();
      customPrompt = body.customPrompt;
      model = body.model;
    } catch {
      /* no body is fine */
    }

    const promptData = await buildPromptData(sessionId, session, db, sourceId);
    const prompt =
      customPrompt?.trim() || generateExecutionAnalysisPrompt(promptData);

    const cycle = createAnalysisCycle(db, sessionId, prompt);

    setImmediate(() => {
      runExecutionAnalysis(
        cycle.id,
        sessionId,
        prompt,
        promptData.projectDir,
        promptData.externalSkillDirs,
        sourceId,
        model,
      ).catch((err) => {
        console.error('Execution analysis failed:', err);
      });
    });

    return NextResponse.json(cycle, { status: 201 });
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
    const sourceId = await resolveSessionSource(req, sessionId);
    const db = getDatabase(sourceId);
    const cycleId = req.nextUrl.searchParams.get('cycleId');
    if (!cycleId)
      return NextResponse.json({ error: 'Missing cycleId' }, { status: 400 });

    if (!deleteAnalysisCycle(db, sessionId, cycleId))
      return NextResponse.json({ error: 'Cycle not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
