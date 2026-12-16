'use client';

import { useRef } from 'react';
import { Loader2, Upload } from 'lucide-react';

const ACCEPTED = '.xlsx,.pptx,.md,.txt,.jpg,.jpeg,.png';

type UploadButtonProps = {
  isUploading: boolean;
  onFile: (file: File) => void;
};

/** Picks one document to attach (the types the server can extract). */
export function UploadButton({ isUploading, onFile }: UploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        onClick={() => inputRef.current?.click()}
        disabled={isUploading}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-2)] hover:bg-[var(--aw-bg-3)] text-[var(--aw-text-1)] transition-colors font-medium disabled:opacity-50"
      >
        {isUploading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Upload className="h-3.5 w-3.5" />
        )}
        {isUploading ? 'Uploading...' : 'Upload'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED}
        className="hidden"
        aria-label="Document file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}
