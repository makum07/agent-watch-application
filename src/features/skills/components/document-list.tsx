'use client';

import { Loader2, Trash2 } from 'lucide-react';
import { cn, formatBytes, formatRelativeTime } from '@/lib/utils';

type DocumentListProps = {
  files: Array<{
    id: string;
    filename: string;
    fileSize: number;
    createdAt: string;
  }>;
  icon: React.ComponentType<{ className?: string }>;
  /** Hover color for the filename link. */
  linkHoverClass: string;
  emptyText: string;
  isLoading?: boolean;
  deletingId: string | null;
  onView: (fileId: string) => void;
  onDelete: (fileId: string) => void;
};

/** The rows of an uploaded-documents panel: open to view, or remove. */
export function DocumentList({
  files,
  icon: Icon,
  linkHoverClass,
  emptyText,
  isLoading,
  deletingId,
  onView,
  onDelete,
}: DocumentListProps) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-3">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--aw-text-4)]" />
      </div>
    );
  }
  if (files.length === 0) {
    return (
      <p className="text-[11px] text-[var(--aw-text-4)] italic">{emptyText}</p>
    );
  }
  return (
    <div className="space-y-1.5">
      {files.map((file) => (
        <div
          key={file.id}
          className="flex items-center gap-2 px-2.5 py-2 rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)] text-xs"
        >
          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--aw-text-2)]" />
          <button
            onClick={() => onView(file.id)}
            className={cn(
              'flex-1 truncate text-left text-[var(--aw-text-1)] hover:underline',
              linkHoverClass,
            )}
            title="View extracted content"
          >
            {file.filename}
          </button>
          <span className="shrink-0 text-[var(--aw-text-4)]">
            {formatBytes(file.fileSize)}
          </span>
          <span className="shrink-0 text-[var(--aw-text-4)]">
            {formatRelativeTime(file.createdAt)}
          </span>
          <button
            onClick={() => onDelete(file.id)}
            disabled={deletingId === file.id}
            className="shrink-0 p-1 rounded hover:bg-[var(--aw-bg-2)] text-[var(--aw-text-4)] hover:text-[var(--aw-red-bright)] disabled:opacity-50"
            title="Remove"
          >
            {deletingId === file.id ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Trash2 className="h-3 w-3" />
            )}
          </button>
        </div>
      ))}
    </div>
  );
}
