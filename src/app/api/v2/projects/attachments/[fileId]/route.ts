import { NextRequest, NextResponse } from 'next/server';
import {
  getProjectContextFile,
  getProjectContextFileRawBuffer,
  deleteProjectContextFile,
} from '@/features/skills/server/project-context';
import { toViewedDocument } from '@/features/skills/server/context-document-upload';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    const { fileId } = await params;
    const file = await getProjectContextFile(fileId);
    if (!file) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }
    const viewed = await toViewedDocument(file, () =>
      getProjectContextFileRawBuffer(fileId),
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
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    const { fileId } = await params;
    await deleteProjectContextFile(fileId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
