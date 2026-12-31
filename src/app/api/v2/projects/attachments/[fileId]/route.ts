import { NextRequest, NextResponse } from 'next/server';
import {
  getProjectContextFile,
  getProjectContextFileRawBuffer,
  deleteProjectContextFile,
} from '@/features/skills/server/project-context';
import { toViewedDocument } from '@/features/skills/server/context-document-upload';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ fileId: string }> },
    user,
  ) => {
    try {
      const { fileId } = await params;
      const file = await getProjectContextFile(user.id, fileId);
      if (!file) {
        return NextResponse.json({ error: 'File not found' }, { status: 404 });
      }
      const viewed = await toViewedDocument(file, () =>
        getProjectContextFileRawBuffer(user.id, fileId),
      );
      if (!viewed) {
        return NextResponse.json(
          { error: 'Image file is missing on disk' },
          { status: 404 },
        );
      }
      return NextResponse.json(viewed);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const DELETE = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ fileId: string }> },
    user,
  ) => {
    try {
      const { fileId } = await params;
      if (!(await deleteProjectContextFile(user.id, fileId)))
        return NextResponse.json({ error: 'File not found' }, { status: 404 });
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
