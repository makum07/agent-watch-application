import { NextRequest, NextResponse } from 'next/server';
import { getSources, addCustomSource } from '@/lib/sources';
import { toSourceStatuses } from '@/features/sources/server/source-status';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(async () => {
  return NextResponse.json({ sources: toSourceStatuses(getSources()) });
});

export const POST = withUser(async (req: NextRequest) => {
  try {
    const { label, path } = await req.json();
    if (typeof label !== 'string' || typeof path !== 'string') {
      return NextResponse.json(
        { error: 'label and path are required' },
        { status: 400 },
      );
    }
    return NextResponse.json({
      sources: toSourceStatuses(addCustomSource(label, path)),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 },
    );
  }
});
