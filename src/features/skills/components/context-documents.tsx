'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { useDeleteSkillDocument } from '../api/delete-skill-document';
import { useSkillDocument } from '../api/get-skill-document';
import { useUploadSkillDocument } from '../api/upload-skill-document';
import type { ClientSkillDetailData } from '../types/skill-detail';
import { DocumentList } from './document-list';
import { DocumentViewerDialog } from './document-viewer-dialog';
import { ErrorBanner } from './error-banner';
import { UploadButton } from './upload-button';

interface ContextDocumentsProps {
  skillId: string;
  sourceId?: string;
  files: ClientSkillDetailData['contextFiles'];
}

export function ContextDocuments({
  skillId,
  sourceId,
  files,
}: ContextDocumentsProps) {
  const upload = useUploadSkillDocument();
  const remove = useDeleteSkillDocument();
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewed = useSkillDocument({
    skillId,
    fileId: viewingId ?? '',
    sourceId,
    queryConfig: { enabled: viewingId !== null },
  });

  const error = upload.error ?? remove.error;

  return (
    <div className="rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[var(--aw-purple-light)]" />
          <span className="text-sm font-medium text-[var(--aw-text-0)]">
            Skill Documents
          </span>
        </div>
        <UploadButton
          isUploading={upload.isPending}
          onFile={(file) => {
            remove.reset();
            upload.mutate({ skillId, sourceId, file });
          }}
        />
      </div>

      <p className="text-[11px] text-[var(--aw-text-4)] mb-3">
        Attach .xlsx, .pptx, .md, .txt, .jpg, .jpeg, or .png files specific to
        this skill only — for context shared across every skill in the project,
        use Project Documents above.
      </p>

      {error && (
        <ErrorBanner
          message={error.message}
          onDismiss={() => {
            upload.reset();
            remove.reset();
          }}
        />
      )}

      <DocumentList
        files={files}
        icon={FileText}
        linkHoverClass="hover:text-[var(--aw-purple-light)]"
        emptyText="No context documents attached."
        deletingId={
          remove.isPending ? (remove.variables?.fileId ?? null) : null
        }
        onView={setViewingId}
        onDelete={(fileId) => {
          upload.reset();
          remove.mutate({ skillId, fileId, sourceId });
        }}
      />

      <DocumentViewerDialog
        open={viewingId !== null}
        onClose={() => setViewingId(null)}
        document={viewed.data}
        error={viewed.error}
        footnote={
          <>
            This is exactly the content included in this skill&apos;s analysis
            prompts.
          </>
        }
      />
    </div>
  );
}
