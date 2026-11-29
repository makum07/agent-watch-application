'use client';

import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import type { ViewedContextFile } from '../types/skill-detail';

type DocumentViewerDialogProps = {
  open: boolean;
  onClose: () => void;
  document: ViewedContextFile | undefined;
  error: Error | null;
  /** Says where the content goes, under the viewer. */
  footnote: React.ReactNode;
};

/** Shows a document's content exactly as the analysis prompt includes it. */
export function DocumentViewerDialog({
  open,
  onClose,
  document,
  error,
  footnote,
}: DocumentViewerDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl bg-[var(--aw-bg-1)] border-[var(--aw-bg-3)] text-[var(--aw-text-0)]">
        <DialogHeader>
          <DialogTitle className="text-sm font-mono">
            {document
              ? document.filename
              : error
                ? 'Could not load'
                : 'Loading…'}
          </DialogTitle>
        </DialogHeader>
        <div className="max-h-[70vh] overflow-y-auto bg-[var(--aw-bg-0)] rounded border border-[var(--aw-bg-2)] p-4">
          {error ? (
            <p className="text-xs text-[var(--aw-red-bright)]">
              {error.message}
            </p>
          ) : !document ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--aw-text-2)]" />
            </div>
          ) : 'dataUrl' in document ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={document.dataUrl}
              alt={document.filename}
              className="max-w-full mx-auto"
            />
          ) : (
            <MarkdownRenderer content={document.extractedText} size="sm" />
          )}
        </div>
        <p className="text-[10px] text-[var(--aw-text-4)]">{footnote}</p>
      </DialogContent>
    </Dialog>
  );
}
