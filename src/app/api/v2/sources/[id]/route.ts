import { NextResponse } from 'next/server';
import { removeCustomSource, isRemovableSource } from '@/lib/sources';
import { toSourceStatuses } from '@/features/sources/server/source-status';
import { withUser } from '@/lib/auth/current-user';

export const DELETE = withUser(
  async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const { id } = await params;
      if (!isRemovableSource(id)) {
        return NextResponse.json(
          { error: 'This source is not removable' },
          { status: 400 },
        );
      }
      return NextResponse.json({
        sources: toSourceStatuses(removeCustomSource(id)),
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : String(err) },
        { status: 400 },
      );
    }
  },
);
