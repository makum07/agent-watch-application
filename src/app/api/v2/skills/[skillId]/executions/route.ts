import { NextRequest, NextResponse } from 'next/server';
import { listSkillExecutions } from '@/features/skills/server/skill-registry';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const GET = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ skillId: string }> },
    user,
  ) => {
    try {
      const { skillId } = await params;
      const url = new URL(req.url);
      const limit = parseInt(url.searchParams.get('limit') ?? '50', 10);
      const offset = parseInt(url.searchParams.get('offset') ?? '0', 10);
      const page = await listSkillExecutions(user.id, skillId, {
        limit,
        offset,
      });
      if (!page)
        return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
      return NextResponse.json(page);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
