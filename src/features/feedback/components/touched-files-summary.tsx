'use client';

import { useState } from 'react';
import { FileCode2 } from 'lucide-react';
import { type StreamEntry } from '@/types/feedback';
import { cn } from '@/lib/utils';
import { FileRow } from './file-row';

export function TouchedFilesSummary({
  entries,
  sessionId,
}: {
  entries: StreamEntry[];
  sessionId: string;
}) {
  const [expandedFile, setExpandedFile] = useState<string | null>(null);

  const files: { path: string; toolName: string; approved?: boolean }[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.kind === 'tool_use' && e.toolInput?.file_path) {
      const fp = String(e.toolInput.file_path);
      if (!seen.has(fp)) {
        seen.add(fp);
        files.push({ path: fp, toolName: e.toolName ?? 'Unknown' });
      }
    }
    // Approval results logged as tool_result with filePath
    const eAny = e as unknown as Record<string, unknown>;
    if (e.kind === 'tool_result' && eAny.filePath) {
      const fp = String(eAny.filePath);
      const approved = eAny.approved as boolean | undefined;
      if (!seen.has(fp)) {
        seen.add(fp);
        files.push({
          path: fp,
          toolName: String(eAny.toolName ?? 'Edit'),
          approved,
        });
      }
    }
  }

  if (files.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-medium text-[var(--aw-text-1)]">
        <FileCode2 className="h-3 w-3 text-[var(--aw-text-3)]" />
        Files Touched
        <span className="text-[10px] text-[var(--aw-text-4)] font-normal">
          ({files.length})
        </span>
      </div>
      <div className="space-y-1 px-3 pb-3">
        {files.map((f) => {
          const isWrite = f.toolName === 'Edit' || f.toolName === 'Write';
          const color = isWrite ? 'var(--aw-orange)' : 'var(--aw-blue-light)';

          return (
            <FileRow
              key={f.path}
              path={f.path}
              sessionId={sessionId}
              accentColor={color}
              isExpanded={expandedFile === f.path}
              onToggle={() =>
                setExpandedFile(expandedFile === f.path ? null : f.path)
              }
              badges={
                <>
                  <span
                    className="text-[9px] px-1.5 py-0.5 rounded shrink-0"
                    style={{ color, background: `${color}15` }}
                  >
                    {f.toolName}
                  </span>
                  {f.approved !== undefined && (
                    <span
                      className={cn(
                        'text-[9px] px-1.5 py-0.5 rounded shrink-0',
                        f.approved
                          ? 'text-[var(--aw-green)] bg-[var(--aw-green)]/10'
                          : 'text-[var(--aw-red-bright)] bg-[var(--aw-red-bright)]/10',
                      )}
                    >
                      {f.approved ? 'approved' : 'denied'}
                    </span>
                  )}
                </>
              }
            />
          );
        })}
      </div>
    </div>
  );
}
