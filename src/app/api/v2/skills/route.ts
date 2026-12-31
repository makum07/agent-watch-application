import { NextRequest, NextResponse } from 'next/server';
import { listSkills } from '@/features/skills/server/skill-registry';
import { syncSkillRegistry } from '@/features/skills/server/skill-sync';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (req: NextRequest) => {
  try {
    const url = new URL(req.url);
    const project = url.searchParams.get('project') || undefined;
    const sourceId = await resolveSourceFromRequest(req);
    const skills = await listSkills({ project }, sourceId);
    return NextResponse.json({ skills });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
});

export const POST = withUser(async (req: NextRequest) => {
  try {
    const sourceId = await resolveSourceFromRequest(req);
    const synced = await syncSkillRegistry(sourceId);
    return NextResponse.json({ synced });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
});
