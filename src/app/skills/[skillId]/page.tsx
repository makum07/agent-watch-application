import { SkillDetail } from '@/features/skills/components/skill-detail';
import { SessionSearch } from '@/features/sessions/components/session-search';

export default async function SkillDetailPage({
  params,
}: {
  params: Promise<{ skillId: string }>;
}) {
  const { skillId } = await params;
  return <SkillDetail skillId={skillId} search={<SessionSearch />} />;
}
