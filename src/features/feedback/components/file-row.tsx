'use client';

import { ChevronRight, FileCode2 } from 'lucide-react';
import { FileContentViewer } from '@/components/shared/collapsible-stream-log';
import { cn } from '@/lib/utils';

export function FileRow({
  path,
  isExpanded,
  onToggle,
  sessionId,
  accentColor,
  badges,
}: {
  path: string;
  isExpanded: boolean;
  onToggle: () => void;
  sessionId: string;
  accentColor: string;
  badges?: React.ReactNode;
}) {
  const fileName = path.split(/[/\\]/).pop() ?? path;

  return (
    <div
      className="rounded border overflow-hidden"
      style={{ borderColor: `${accentColor}30` }}
    >
      <button
        className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-[var(--aw-bg-1)] transition-colors text-left min-w-0"
        onClick={onToggle}
        title={path}
      >
        <FileCode2
          className="h-3 w-3 shrink-0"
          style={{ color: accentColor }}
        />
        <span className="flex-1 min-w-0">
          <span className="block text-[10px] font-medium text-[var(--aw-text-0)] truncate">
            {fileName}
          </span>
          {path !== fileName && (
            <span className="block text-[9px] font-mono text-[var(--aw-text-4)] truncate">
              {path}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">{badges}</span>
        <ChevronRight
          className={cn(
            'h-2.5 w-2.5 text-[var(--aw-text-4)] shrink-0 transition-transform',
            isExpanded && 'rotate-90',
          )}
        />
      </button>
      {isExpanded && (
        <FileContentViewer sessionId={sessionId} filePath={path} />
      )}
    </div>
  );
}
