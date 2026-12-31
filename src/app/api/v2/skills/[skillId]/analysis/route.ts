import { NextRequest, NextResponse } from 'next/server';
import {
  listAnalysisCycles,
  getNextCycleNumber,
  createAnalysisCycle,
} from '@/features/skills/server/skill-analysis-cycles';
import {
  getSkillDetail,
  listSkillFeedbackIds,
} from '@/features/skills/server/skill-registry';
import {
  generateAnalysisPrompt,
  generatePromptPreview,
} from '@/features/skills/server/skill-analysis-prompt';
import { runSkillAnalysis } from '@/features/skills/server/self-healing-controller';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ skillId: string }> },
) {
  try {
    const { skillId } = await params;
    const sourceId = await resolveSourceFromRequest(req);

    const preview = req.nextUrl.searchParams.get('preview');
    if (preview === '1') {
      const prompt = await generatePromptPreview(skillId, sourceId);
      if (!prompt)
        return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
      return NextResponse.json({ prompt });
    }

    const cycles = listAnalysisCycles(skillId, sourceId);
    return NextResponse.json({ cycles });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ skillId: string }> },
) {
  try {
    const { skillId } = await params;
    const sourceId = await resolveSourceFromRequest(req);
    let customPrompt: string | undefined;
    let model: string | undefined;

    try {
      const body = await req.json();
      customPrompt = body.customPrompt;
      model = body.model;
    } catch {
      // No body — that's fine
    }

    const detail = await getSkillDetail(skillId, sourceId);
    if (!detail) {
      return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
    }

    const cycleNumber = getNextCycleNumber(skillId, sourceId);
    const prompt =
      customPrompt ||
      (await generatePromptPreview(skillId, sourceId)) ||
      generateAnalysisPrompt(detail.skill, detail);

    const sessionIds = [
      ...new Set(detail.recentExecutions.map((e) => e.sessionId)),
    ];
    const feedbackIds = listSkillFeedbackIds(skillId, sourceId);

    const cycle = createAnalysisCycle(
      skillId,
      cycleNumber,
      'manual',
      prompt,
      sessionIds,
      feedbackIds,
      sourceId,
    );

    setImmediate(() => {
      runSkillAnalysis(cycle.id, skillId, customPrompt, sourceId, model).catch(
        (err) => {
          console.error('Skill analysis failed:', err);
        },
      );
    });

    return NextResponse.json(cycle, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
