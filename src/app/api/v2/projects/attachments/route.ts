import { NextRequest, NextResponse } from 'next/server';
import {
  listProjectContextFiles,
  createProjectContextFile,
  computeProjectSlug,
} from '@/features/skills/server/project-context';
import {
  ContextUploadError,
  contextDocumentsDir,
  saveContextDocument,
} from '@/features/skills/server/context-document-upload';
import { resolveSourceFromRequest } from '@/lib/api/resolve-source';
import { withUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (req: NextRequest, _context, user) => {
  try {
    const project = req.nextUrl.searchParams.get('project');
    if (!project) {
      return NextResponse.json(
        { error: 'project is required' },
        { status: 400 },
      );
    }
    const sourceId = await resolveSourceFromRequest(req);
    const files = (
      await listProjectContextFiles(user.id, project, sourceId)
    ).map(({ extractedText, ...summary }) => {
      void extractedText;
      return summary;
    });
    return NextResponse.json({ files });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
});

export const POST = withUser(async (req: NextRequest, _context, user) => {
  try {
    const sourceId = await resolveSourceFromRequest(req);

    const formData = await req.formData();
    const project = formData.get('project');
    if (typeof project !== 'string' || !project) {
      return NextResponse.json(
        { error: 'project is required' },
        { status: 400 },
      );
    }

    const saved = await saveContextDocument(
      formData.get('file'),
      contextDocumentsDir(
        'project-attachments',
        sourceId,
        computeProjectSlug(project),
      ),
    );

    const record = await createProjectContextFile(
      user.id,
      project,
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
});
