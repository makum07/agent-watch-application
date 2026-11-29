'use client';

import { useState } from 'react';
import { FolderGit2 } from 'lucide-react';
import { useDeleteProjectDocument } from '../api/delete-project-document';
import { useProjectDocument } from '../api/get-project-document';
import { useProjectDocuments } from '../api/get-project-documents';
import { useUploadProjectDocument } from '../api/upload-project-document';
import { DocumentList } from './document-list';
import { DocumentViewerDialog } from './document-viewer-dialog';
import { ErrorBanner } from './error-banner';
import { UploadButton } from './upload-button';

interface ProjectContextDocumentsProps {
  project: string;
  sourceId?: string;
}

// Sibling to ContextDocuments (skill-scoped) — this one is shared by every
// skill under the same `project`, so it's uploaded once instead of
// re-uploaded per skill. It loads its own list, so it can be opened from the
// skills list without opening a specific skill first.
// See generateAnalysisPrompt in server/self-healing-controller.ts for how both
// scopes are merged into one prompt.
export function ProjectContextDocuments({
  project,
  sourceId,
}: ProjectContextDocumentsProps) {
  const documents = useProjectDocuments({ project, sourceId });
  const upload = useUploadProjectDocument();
  const remove = useDeleteProjectDocument();
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewed = useProjectDocument({
    fileId: viewingId ?? '',
    sourceId,
    queryConfig: { enabled: viewingId !== null },
  });

  const error = documents.error ?? upload.error ?? remove.error;

  return (
    <div className="rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <FolderGit2 className="h-4 w-4 text-[var(--aw-blue)]" />
          <span className="text-sm font-medium text-[var(--aw-text-0)]">
            Project Documents
          </span>
        </div>
        <UploadButton
          isUploading={upload.isPending}
          onFile={(file) => {
            remove.reset();
            upload.mutate({ project, sourceId, file });
          }}
        />
      </div>

      <p className="text-[11px] text-[var(--aw-text-4)] mb-3">
        Attach .xlsx, .pptx, .md, .txt, .jpg, .jpeg, or .png files once here —
        they&apos;re shared by every skill in{' '}
        <span className="font-mono text-[var(--aw-text-2)]">{project}</span>, so
        you don&apos;t need to re-upload per skill.
      </p>

      {error && (
        <ErrorBanner
          message={error.message}
          onDismiss={() => {
            upload.reset();
            remove.reset();
            if (documents.error) documents.refetch();
          }}
        />
      )}

      <DocumentList
        files={documents.data ?? []}
        icon={FolderGit2}
        linkHoverClass="hover:text-[var(--aw-blue)]"
        emptyText="No project documents attached."
        isLoading={documents.isPending}
        deletingId={
          remove.isPending ? (remove.variables?.fileId ?? null) : null
        }
        onView={setViewingId}
        onDelete={(fileId) => {
          upload.reset();
          remove.mutate({ project, fileId, sourceId });
        }}
      />

      <DocumentViewerDialog
        open={viewingId !== null}
        onClose={() => setViewingId(null)}
        document={viewed.data}
        error={viewed.error}
        footnote="This is exactly the content included in the analysis prompt for every skill in this project."
      />
    </div>
  );
}
