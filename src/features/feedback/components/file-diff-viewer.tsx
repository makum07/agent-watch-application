'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2 } from 'lucide-react';
import { type FileChange } from '@/types/feedback';
import {
  FileContentViewer,
  DiffLines,
} from '@/components/shared/collapsible-stream-log';
import { cn } from '@/lib/utils';

function detectLang(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    ts: 'ts',
    tsx: 'tsx',
    js: 'js',
    jsx: 'jsx',
    py: 'py',
    go: 'go',
    rs: 'rs',
    rb: 'rb',
    md: 'md',
    mdx: 'md',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'toml',
    css: 'css',
    scss: 'scss',
    html: 'html',
    sh: 'sh',
  };
  return map[ext] || ext || 'txt';
}

export function FileDiffViewer({
  changes,
  sessionId,
}: {
  changes: FileChange[];
  sessionId: string;
}) {
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());
  const [fileViewMode, setFileViewMode] = useState<
    Record<string, 'diff' | 'file'>
  >({});

  const totalAdd = changes.reduce((s, c) => s + c.additions, 0);
  const totalDel = changes.reduce((s, c) => s + c.deletions, 0);

  const toggle = (fp: string) =>
    setExpandedFiles((prev) => {
      const next = new Set(prev);
      next.has(fp) ? next.delete(fp) : next.add(fp);
      return next;
    });

  return (
    <div>
      {/* Section header */}
      <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-medium text-[var(--aw-text-1)]">
        <FileCode2 className="h-3 w-3 text-[var(--aw-text-3)]" />
        Files Changed
        <span className="text-[10px] text-[var(--aw-text-4)] font-normal">
          ({changes.length})
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-[10px] font-mono">
          {totalAdd > 0 && (
            <span className="text-[var(--aw-green)]">+{totalAdd}</span>
          )}
          {totalDel > 0 && (
            <span className="text-[var(--aw-red-bright)]">−{totalDel}</span>
          )}
        </span>
      </div>

      {/* Per-file rows */}
      <div className="mx-3 mb-3 rounded border border-[var(--aw-bg-2)] divide-y divide-[var(--aw-bg-2)] overflow-hidden">
        {changes.map((fc) => {
          const isExpanded = expandedFiles.has(fc.filePath);
          const fileName = fc.filePath.split(/[/\\]/).pop() ?? fc.filePath;
          const lang = detectLang(fc.filePath);
          const typeColor =
            fc.type === 'create'
              ? 'var(--aw-green)'
              : fc.type === 'delete'
                ? 'var(--aw-red-bright)'
                : 'var(--aw-orange)';
          const typeBg =
            fc.type === 'create'
              ? 'var(--aw-green)'
              : fc.type === 'delete'
                ? 'var(--aw-red-bright)'
                : 'var(--aw-orange)';
          const typeLabel =
            fc.type === 'create'
              ? '+ Create'
              : fc.type === 'delete'
                ? '✕ Delete'
                : '✎ Modify';

          return (
            <div key={fc.filePath}>
              {/* File header row */}
              <button
                onClick={() => toggle(fc.filePath)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 hover:bg-[var(--aw-bg-1)] transition-colors text-left min-w-0"
              >
                {isExpanded ? (
                  <ChevronDown className="h-2.5 w-2.5 text-[var(--aw-text-4)] shrink-0" />
                ) : (
                  <ChevronRight className="h-2.5 w-2.5 text-[var(--aw-text-4)] shrink-0" />
                )}

                {/* Type badge */}
                <span
                  className="shrink-0 text-[9px] font-bold px-1 py-0.5 rounded border"
                  style={{
                    color: typeColor,
                    borderColor: `${typeBg}40`,
                    backgroundColor: `${typeBg}12`,
                  }}
                >
                  {typeLabel}
                </span>

                {/* File name + path subtitle */}
                <span className="flex-1 min-w-0">
                  <span className="block text-[11px] font-semibold text-[var(--aw-text-0)] truncate">
                    {fileName}
                  </span>
                  {!isExpanded && fc.filePath !== fileName && (
                    <span
                      className="block text-[9px] font-mono text-[var(--aw-text-4)] truncate"
                      title={fc.filePath}
                    >
                      {fc.filePath}
                    </span>
                  )}
                </span>
                <span className="text-[9px] text-[var(--aw-text-4)] font-mono shrink-0">
                  {lang}
                </span>

                {/* +/- stats */}
                <span className="shrink-0 flex items-center gap-1.5 font-mono text-[10px]">
                  {fc.additions > 0 && (
                    <span className="text-[var(--aw-green)]">
                      +{fc.additions}
                    </span>
                  )}
                  {fc.deletions > 0 && (
                    <span className="text-[var(--aw-red-bright)]">
                      −{fc.deletions}
                    </span>
                  )}
                </span>
              </button>

              {/* Expanded: diff or file view */}
              {isExpanded &&
                (() => {
                  const mode = fileViewMode[fc.filePath] ?? 'diff';
                  return (
                    <div className="border-t border-[var(--aw-bg-2)]">
                      <div className="flex items-center gap-1.5 px-3 py-1 bg-[var(--aw-bg-4)] border-b border-[var(--aw-bg-2)] min-w-0">
                        <span
                          className="text-[9px] font-mono text-[var(--aw-text-4)] truncate flex-1 min-w-0"
                          title={fc.filePath}
                        >
                          {fc.filePath}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setFileViewMode((prev) => ({
                              ...prev,
                              [fc.filePath]: mode === 'diff' ? 'file' : 'diff',
                            }));
                          }}
                          className={cn(
                            'text-[9px] flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors',
                            mode === 'file'
                              ? 'text-[var(--aw-blue)] bg-[var(--aw-blue)]/10'
                              : 'text-[var(--aw-text-4)] hover:text-[var(--aw-text-2)]',
                          )}
                        >
                          <FileCode2 className="h-2.5 w-2.5" />{' '}
                          {mode === 'file' ? 'Diff' : 'View File'}
                        </button>
                      </div>
                      {mode === 'diff' ? (
                        fc.diff ? (
                          <DiffLines diff={fc.diff} />
                        ) : (
                          <p className="px-3 py-2 text-[10px] text-[var(--aw-text-4)]">
                            No diff available
                          </p>
                        )
                      ) : (
                        <FileContentViewer
                          sessionId={sessionId}
                          filePath={fc.filePath}
                        />
                      )}
                    </div>
                  );
                })()}
            </div>
          );
        })}
      </div>
    </div>
  );
}
