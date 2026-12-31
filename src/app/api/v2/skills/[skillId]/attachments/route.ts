import { NextRequest, NextResponse } from 'next/server';
import { getSkillDetail } from '@/features/skills/server/skill-registry';
import { createContextFile } from '@/features/skills/server/skill-documents';
import {
  ContextUploadError,
  contextDocumentsDir,
  saveContextDocument,
} from '@/features/skills/server/context-document-upload';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const POST = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ skillId: string }> },
    user,
  ) => {
    try {
      const { skillId } = await params;
      const sourceId = await resolveSourceFromRequest(req);

      const detail = await getSkillDetail(user.id, skillId, sourceId);
      if (!detail) {
        return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
      }

      const formData = await req.formData();
      const saved = await saveContextDocument(
        formData.get('file'),
        contextDocumentsDir('skill-attachments', sourceId, skillId),
      );

      const record = await createContextFile(
        user.id,
        skillId,
        saved.filename,
        saved.mimeType,
        saved.fileSize,
        saved.rawPath,
        saved.textPath,
        saved.extractedText,
      );
      if (!record)
        return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
      const { extractedText, ...summary } = record;
      void extractedText;

      return NextResponse.json(summary, { status: 201 });
    } catch (err) {
      if (err instanceof ContextUploadError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
