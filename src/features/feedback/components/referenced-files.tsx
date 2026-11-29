'use client';

import { useState } from 'react';
import { FileCode2 } from 'lucide-react';
import { FileRow } from './file-row';

function extractFilePathsFromText(text: string): string[] {
  const paths = new Set<string>();
  // Match file paths with extensions (e.g., src/foo/bar.ts, .claude/skills/agent.md)
  const fileRegex =
    /(?:^|\s|`|"|\()([a-zA-Z0-9_./-]+\/[a-zA-Z0-9_.-]+\.[a-zA-Z]{1,10})(?:\s|`|"|,|\)|$)/gm;
  let m;
  while ((m = fileRegex.exec(text)) !== null) {
    const fp = m[1].trim();
    // Filter out URLs and very short matches
    if (!fp.includes('://') && fp.length > 3 && !fp.startsWith('http')) {
      paths.add(fp);
    }
  }
  return Array.from(paths);
}

export function ReferencedFiles({
  sessionId,
  responseText,
}: {
  sessionId: string;
  responseText: string;
}) {
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const filePaths = extractFilePathsFromText(responseText);

  if (filePaths.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-medium text-[var(--aw-text-1)]">
        <FileCode2 className="h-3 w-3 text-[var(--aw-text-3)]" />
        Files Referenced
        <span className="text-[10px] text-[var(--aw-text-4)] font-normal">
          ({filePaths.length})
        </span>
      </div>
      <div className="space-y-1 px-3 pb-3">
        {filePaths.map((fp) => (
          <FileRow
            key={fp}
            path={fp}
            sessionId={sessionId}
            accentColor="var(--aw-blue-light)"
            isExpanded={expandedFile === fp}
            onToggle={() => setExpandedFile(expandedFile === fp ? null : fp)}
          />
        ))}
      </div>
    </div>
  );
}
