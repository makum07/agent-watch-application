import { NextRequest, NextResponse } from 'next/server';
import { isPreferenceKey, setPreference } from '@/lib/services/preferences';
import { withUser } from '@/lib/auth/current-user';

export const PUT = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ key: string }> },
    user,
  ) => {
    const { key } = await params;
    if (!isPreferenceKey(key)) {
      return NextResponse.json(
        { error: `Unknown preference: ${key}` },
        { status: 400 },
      );
    }
    const { value } = await req.json();
    await setPreference(user.id, key, value);
    return NextResponse.json({ ok: true });
  },
);
