import { NextResponse } from 'next/server';
import { getPreferences } from '@/lib/services/preferences';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(async (_req, _context, user) => {
  const prefs = await getPreferences(user.id);
  return NextResponse.json(prefs);
});
