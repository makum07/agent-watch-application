import { NextRequest, NextResponse } from 'next/server';
import { getSkillDetail } from '@/features/skills/server/skill-registry';
import { createContextFile } from '@/features/skills/server/skill-documents';
import {
  ContextUploadError,
  contextDocumentsDir,
  saveContextDocument,
} from '@/features/skills/server/context-document-upload';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ skillId: string }> },
) {
  try {
    const { skillId } = await params;
    const sourceId = await resolveSourceFromRequest(req);

    const detail = await getSkillDetail(skillId, sourceId);
    if (!detail) {
      return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
    }

    const formData = await req.formData();
    const saved = await saveContextDocument(
      formData.get('file'),
      contextDocumentsDir('skill-attachments', sourceId, skillId),
    );

    const record = createContextFile(
      skillId,
      saved.filename,
      saved.mimeType,
      saved.fileSize,
      saved.rawPath,
      saved.textPath,
      saved.extractedText,
      sourceId,
    );
    const { extractedText, ...summary } = record;
    void extractedText;

    return NextResponse.json(summary, { status: 201 });
  } catch (err) {
    if (err instanceof ContextUploadError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
