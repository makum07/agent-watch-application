import { SkillsDashboard } from '@/features/skills/components/skills-dashboard';
import { SourceSwitcher } from '@/features/sources/components/source-switcher';
import { SessionSearch } from '@/features/sessions/components/session-search';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

export default async function SkillsPage() {
  const sourceId = (await cookies()).get('aw-source')?.value ?? '';
  return (
    <SkillsDashboard
      sourceSwitcher={<SourceSwitcher initialSourceId={sourceId} />}
      search={<SessionSearch />}
    />
  );
}
