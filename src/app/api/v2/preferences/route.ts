import { NextResponse } from 'next/server';
import { getPreferences } from '@/lib/services/preferences';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(async () => {
  const prefs = await getPreferences();
  return NextResponse.json(prefs);
});
