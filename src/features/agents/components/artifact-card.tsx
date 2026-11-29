'use client';

import { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  ExternalLink,
  Copy,
  Check,
  Eye,
  Code,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/store/workspace-store';
import {
  InlineCode,
  InlineMarkdown,
} from '@/components/shared/inline-markdown';
import { putArtifactContent } from '@/lib/artifact-content-cache';

// Re-use the same rendering logic as the full pane view
// We import inline to keep the component self-contained
function getFileEmoji(lang: string): string {
  if (lang === 'markdown') return '📄';
  if (lang === 'typescript' || lang === 'tsx') return '📘';
  if (lang === 'javascript' || lang === 'jsx') return '📙';
  if (lang === 'python') return '🐍';
  if (lang === 'json') return '🔧';
  if (lang === 'css' || lang === 'scss') return '🎨';
  if (lang === 'html') return '🌐';
  if (lang === 'bash' || lang === 'sh') return '⚡';
  if (lang === 'sql') return '🗄️';
  return '📄';
}

function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'tsx',
    js: 'javascript',
    jsx: 'jsx',
    py: 'python',
    rb: 'ruby',
    go: 'go',
    rs: 'rust',
    md: 'markdown',
    mdx: 'markdown',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    toml: 'toml',
    css: 'css',
    scss: 'scss',
    html: 'html',
    xml: 'xml',
    sh: 'bash',
    bash: 'bash',
    sql: 'sql',
  };
  return map[ext] || 'plaintext';
}

interface ArtifactCardProps {
  toolId: string;
  operationType: 'create' | 'modify';
  filePath: string;
  content: string;
  paneId: string;
}

export function ArtifactCard({
  toolId,
  operationType,
  filePath,
  content,
  paneId,
}: ArtifactCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<'rendered' | 'source'>('rendered');
  const [copied, setCopied] = useState(false);
  const { addTabToPane, setFocusedPane } = useWorkspaceStore();

  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const lang = detectLanguage(filePath);
  const lines = content.split('\n');
  const isMarkdown = lang === 'markdown';
  const isCreate = operationType === 'create';

  const openAsTab = (e: React.MouseEvent) => {
    e.stopPropagation();
    putArtifactContent(toolId, { filePath, content, lang });
    addTabToPane(paneId, {
      type: 'artifact-content' as const,
      artifactId: toolId,
      label: fileName,
    });
    setFocusedPane(paneId);
  };

  const copy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div
      className={cn(
        'rounded-md border overflow-hidden',
        isCreate
          ? 'border-[var(--aw-green-bg-2)]'
          : 'border-[var(--aw-orange-bg)]',
      )}
    >
      {/* Header — matches ArtifactPaneView toolbar style */}
      <div
        className={cn(
          'flex items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors',
          isCreate
            ? 'bg-[var(--aw-create-bg)] hover:bg-[var(--aw-create-bg-hover)]'
            : 'bg-[var(--aw-modify-bg)] hover:bg-[var(--aw-modify-bg-hover)]',
        )}
        onClick={() => setExpanded(!expanded)}
      >
        {/* Operation badge */}
        <span
          className={cn(
            'text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 border',
            isCreate
              ? 'text-[var(--aw-green)] bg-[var(--aw-green)]/10 border-[var(--aw-green)]/30'
              : 'text-[var(--aw-orange)] bg-[var(--aw-orange)]/10 border-[var(--aw-orange)]/30',
          )}
        >
          {isCreate ? '+ Create' : '✎ Edit'}
        </span>

        {/* File icon + name */}
        <span className="text-base leading-none shrink-0">
          {getFileEmoji(lang)}
        </span>
        <span className="text-sm font-semibold text-[var(--aw-text-0)] truncate flex-1">
          {fileName}
        </span>

        {/* Metadata */}
        <span className="text-[10px] text-[var(--aw-text-2)] font-mono shrink-0">
          {lang}
        </span>
        <span className="text-[10px] text-[var(--aw-text-4)] shrink-0">
          {lines.length} lines
        </span>

        {/* Actions — only visible when hovered or expanded */}
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={copy}
            className="p-1 rounded text-[var(--aw-text-4)] hover:text-[var(--aw-text-0)] hover:bg-white/10 transition-colors"
            title="Copy content"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[var(--aw-green)]" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </button>
          <button
            onClick={openAsTab}
            className="p-1 rounded text-[var(--aw-text-4)] hover:text-[var(--aw-text-0)] hover:bg-white/10 transition-colors"
            title="Open as tab"
          >
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--aw-text-4)] shrink-0" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-[var(--aw-text-4)] shrink-0" />
        )}
      </div>

      {/* Expanded content */}
      {expanded && (
        <div
          className="border-t"
          style={{
            borderColor: isCreate
              ? 'var(--aw-green-bg-2)'
              : 'var(--aw-orange-bg)',
          }}
        >
          {/* Sub-toolbar: file path + view toggle */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-[var(--aw-bg-4)] border-b border-[var(--aw-bg-2)]">
            <span className="text-[10px] font-mono text-[var(--aw-text-4)] truncate flex-1">
              {filePath}
            </span>
            {isMarkdown && (
              <div className="flex rounded border border-[var(--aw-bg-3)] overflow-hidden shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewMode('rendered');
                  }}
                  className={cn(
                    'flex items-center gap-1 px-2 py-0.5 text-[10px] transition-colors',
                    viewMode === 'rendered'
                      ? 'bg-[var(--aw-bg-2)] text-[var(--aw-text-0)]'
                      : 'text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)]',
                  )}
                >
                  <Eye className="h-2.5 w-2.5" />
                  Preview
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewMode('source');
                  }}
                  className={cn(
                    'flex items-center gap-1 px-2 py-0.5 text-[10px] border-l border-[var(--aw-bg-3)] transition-colors',
                    viewMode === 'source'
                      ? 'bg-[var(--aw-bg-2)] text-[var(--aw-text-0)]'
                      : 'text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)]',
                  )}
                >
                  <Code className="h-2.5 w-2.5" />
                  Source
                </button>
              </div>
            )}
          </div>

          {/* Content */}
          <div className="max-h-80 overflow-auto bg-[var(--aw-bg-4)]">
            {isMarkdown && viewMode === 'rendered' ? (
              <InlineMarkdown content={content} />
            ) : (
              <InlineCode lines={lines} />
            )}
          </div>

          {lines.length > 30 && (
            <div className="px-3 py-2 text-center text-[10px] text-[var(--aw-text-4)] border-t border-[var(--aw-bg-2)] bg-[var(--aw-bg-4)]">
              {lines.length} lines ·{' '}
              <button
                onClick={openAsTab}
                className="text-[var(--aw-blue)] hover:underline"
              >
                Open as tab to see all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
