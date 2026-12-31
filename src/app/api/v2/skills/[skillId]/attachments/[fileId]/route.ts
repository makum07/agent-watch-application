import { NextRequest, NextResponse } from 'next/server';
import {
  getContextFile,
  getContextFileRawBuffer,
  deleteContextFile,
} from '@/features/skills/server/skill-documents';
import { toViewedDocument } from '@/features/skills/server/context-document-upload';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ fileId: string }> },
  ) => {
    try {
      const { fileId } = await params;
      const file = await getContextFile(fileId);
      if (!file) {
        return NextResponse.json({ error: 'File not found' }, { status: 404 });
      }
      const viewed = await toViewedDocument(file, () =>
        getContextFileRawBuffer(fileId),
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
    { params }: { params: Promise<{ skillId: string; fileId: string }> },
  ) => {
    try {
      const { fileId } = await params;
      await deleteContextFile(fileId);
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
