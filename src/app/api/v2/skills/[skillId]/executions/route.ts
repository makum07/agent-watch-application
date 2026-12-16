import { NextRequest, NextResponse } from 'next/server';
import { listSkillExecutions } from '@/features/skills/server/skill-registry';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ skillId: string }> },
) {
  try {
    const { skillId } = await params;
    const url = new URL(req.url);
    const limit = parseInt(url.searchParams.get('limit') ?? '50', 10);
    const offset = parseInt(url.searchParams.get('offset') ?? '0', 10);
    const sourceId = await resolveSourceFromRequest(req);
    return NextResponse.json(
      listSkillExecutions(skillId, { limit, offset }, sourceId),
    );
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
