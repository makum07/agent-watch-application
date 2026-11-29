'use client';

import { useState } from 'react';
import {
  ChevronRight,
  Terminal,
  FileText,
  Search,
  Globe,
  Code2,
  Wrench,
  Pencil,
  FilePlus,
  FileSearch,
  Zap,
  Users,
  Lock,
} from 'lucide-react';
import { cn, isPermissionDenial } from '@/lib/utils';
import type { ContentBlock } from '@/types/session';
import { ArtifactCard } from './artifact-card';

// Tools that write files — rendered as artifact cards instead of generic tool cards
const ARTIFACT_WRITE_TOOLS = new Set(['Write', 'NotebookEdit']);
const ARTIFACT_EDIT_TOOLS = new Set(['Edit']);

const TOOL_ICONS: Record<string, React.FC<{ className?: string }>> = {
  Bash: Terminal,
  Read: FileSearch,
  Write: FilePlus,
  Edit: Pencil,
  NotebookEdit: Pencil,
  Grep: Search,
  Glob: Search,
  WebSearch: Globe,
  WebFetch: Globe,
  Agent: Users,
  Task: Users,
  Workflow: Zap,
  AskUserQuestion: Code2,
};

function ToolIcon({ name }: { name: string }) {
  const Icon = TOOL_ICONS[name] || Wrench;
  return <Icon className="h-3.5 w-3.5" />;
}

function extractResultText(content: ContentBlock[] | undefined): string {
  if (!content || content.length === 0) return '';
  return content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { type: 'text'; text: string }).text)
    .join('\n')
    .trim();
}

function getToolSummary(name: string, input: Record<string, unknown>): string {
  if (name === 'Read')
    return String(input.file_path || '')
      .split(/[/\\]/)
      .slice(-2)
      .join('/');
  if (name === 'Write' || name === 'Edit')
    return String(input.file_path || '')
      .split(/[/\\]/)
      .slice(-2)
      .join('/');
  if (name === 'Bash') return String(input.command || '').slice(0, 60);
  if (name === 'Grep') return `"${String(input.pattern || '')}"`;
  if (name === 'Glob') return String(input.pattern || '');
  if (name === 'Agent' || name === 'Task')
    return String(input.description || input.prompt || '').slice(0, 60);
  if (name === 'Workflow') return String(input.description || '').slice(0, 60);
  if (name === 'WebSearch') return String(input.query || '').slice(0, 60);
  if (name === 'WebFetch') return String(input.url || '').slice(0, 60);
  return JSON.stringify(input).slice(0, 60);
}

const AGENT_SPAWN_TOOLS = new Set(['Agent', 'Task', 'Workflow']);

interface ToolCallWithResultProps {
  id: string;
  name: string;
  input: Record<string, unknown>;
  result?: ContentBlock[];
  isError?: boolean;
  compact?: boolean;
}

export function ToolCallWithResult({
  id,
  name,
  input,
  result,
  isError,
  paneId = '',
  compact = false,
}: ToolCallWithResultProps & { paneId?: string }) {
  const [expanded, setExpanded] = useState(false);
  const isAgentSpawn = AGENT_SPAWN_TOOLS.has(name);

  // Artifact write tools — render as rich artifact card instead of generic tool card
  if (ARTIFACT_WRITE_TOOLS.has(name) || ARTIFACT_EDIT_TOOLS.has(name)) {
    const filePath = String(input?.file_path || input?.notebook_path || '');
    const content = String(
      input?.content || // Write
        input?.new_string || // Edit (show what was written)
        input?.source || // NotebookEdit
        '',
    );
    const operationType: 'create' | 'modify' = ARTIFACT_WRITE_TOOLS.has(name)
      ? 'create'
      : 'modify';
    if (filePath && content) {
      return (
        <ArtifactCard
          toolId={id}
          operationType={operationType}
          filePath={filePath}
          content={content}
          paneId={paneId}
        />
      );
    }
  }
  const hasResult = result && result.length > 0;
  const resultText = extractResultText(result);
  const isDenied = (isError ?? false) && isPermissionDenial(resultText);
  const summary = getToolSummary(name, input);
  const resultBadge = getResultBadge(
    name,
    resultText,
    isError ?? false,
    hasResult ?? false,
    isDenied,
  );

  // Color coding — denials get a distinct amber so they don't read as a generic
  // runtime error (or, worse, a normal step).
  const borderColor = isDenied
    ? 'var(--aw-yellow)'
    : isError
      ? 'var(--aw-red)'
      : isAgentSpawn
        ? 'var(--aw-blue)'
        : name === 'Bash'
          ? 'var(--aw-green-bright)'
          : 'var(--aw-bg-3)';

  const iconColor = isDenied
    ? 'var(--aw-yellow)'
    : isError
      ? 'var(--aw-red)'
      : isAgentSpawn
        ? 'var(--aw-blue)'
        : name === 'Bash'
          ? 'var(--aw-green-bright)'
          : name === 'Read'
            ? 'var(--aw-blue-light)'
            : 'var(--aw-text-1)';

  return (
    <div
      className={cn(
        'rounded border overflow-hidden',
        compact ? 'text-[11px]' : 'text-xs',
      )}
      style={{
        borderColor: `color-mix(in oklch, ${borderColor} ${compact ? 20 : 30}%, transparent)`,
        backgroundColor: `color-mix(in oklch, ${borderColor} 6%, transparent)`,
      }}
    >
      {/* Header — always visible */}
      <button
        className={cn(
          'w-full flex items-center gap-2 hover:bg-[var(--aw-bg-1)] transition-colors text-left',
          compact ? 'px-2 py-1' : 'px-3 py-2',
        )}
        onClick={() => setExpanded(!expanded)}
      >
        <span style={{ color: compact ? `${iconColor}99` : iconColor }}>
          <ToolIcon name={name} />
        </span>
        <span
          className={cn(
            'font-semibold',
            compact ? 'text-[var(--aw-text-2)]' : 'text-[var(--aw-text-0)]',
          )}
        >
          {name}
        </span>
        {summary && (
          <span
            className={cn(
              'font-mono truncate flex-1',
              compact
                ? 'text-[var(--aw-text-3)] text-[10px]'
                : 'text-[var(--aw-text-1)] text-[11px]',
            )}
          >
            {summary}
          </span>
        )}
        {resultBadge && (
          <span
            className="text-[10px] font-medium shrink-0 px-1.5 py-0.5 rounded inline-flex items-center gap-1"
            style={
              isDenied
                ? {
                    color: 'var(--aw-yellow)',
                    backgroundColor: 'var(--aw-yellow)18',
                  }
                : isError
                  ? {
                      color: 'var(--aw-red)',
                      backgroundColor: 'var(--aw-red)14',
                    }
                  : isAgentSpawn
                    ? {
                        color: 'var(--aw-blue)',
                        backgroundColor: 'var(--aw-blue)14',
                      }
                    : {
                        color: compact
                          ? 'var(--aw-text-4)'
                          : 'var(--aw-text-3)',
                      }
            }
          >
            {isDenied && <Lock className="h-2.5 w-2.5" />}
            {resultBadge}
          </span>
        )}
        <ChevronRight
          className={cn(
            'h-3 w-3 shrink-0 text-[var(--aw-text-3)] transition-transform',
            expanded && 'rotate-90',
          )}
        />
      </button>

      {/* Expanded: input + result */}
      {expanded && (
        <div
          className="border-t px-3 py-2 space-y-2"
          style={{ borderColor: `${borderColor}30` }}
        >
          {/* Input */}
          <div>
            <div className="text-[10px] text-[var(--aw-text-3)] font-semibold mb-1 uppercase tracking-wider">
              Input
            </div>
            <pre className="text-[11px] font-mono text-[var(--aw-text-1)] bg-[var(--aw-bg-0)] rounded p-2 overflow-x-auto max-h-40 whitespace-pre-wrap">
              {formatInput(name, input)}
            </pre>
          </div>

          {/* Result */}
          {hasResult && (
            <div>
              <div
                className={cn(
                  'text-[10px] font-semibold mb-1 uppercase tracking-wider',
                  isDenied
                    ? 'text-[var(--aw-yellow)]'
                    : isError
                      ? 'text-[var(--aw-red)]'
                      : 'text-[var(--aw-green)]',
                )}
              >
                {isDenied ? 'Permission denied' : isError ? 'Error' : 'Output'}
              </div>
              <pre
                className={cn(
                  'text-[11px] font-mono rounded p-2 overflow-x-auto max-h-48 whitespace-pre-wrap',
                  isDenied
                    ? 'text-[var(--aw-yellow)] bg-[var(--aw-yellow)]/5'
                    : isError
                      ? 'text-[var(--aw-red)] bg-[var(--aw-red)]/5'
                      : 'text-[var(--aw-text-1)] bg-[var(--aw-bg-0)]',
                )}
              >
                {resultText || '(empty)'}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function getResultBadge(
  name: string,
  resultText: string,
  isError: boolean,
  hasResult: boolean,
  isDenied = false,
): string | null {
  if (isDenied) return 'denied';
  if (isError) return 'error';
  if (name === 'Agent' || name === 'Task') return '→ spawned';
  if (name === 'Workflow') return '→ launched';
  if (!hasResult) return null;
  const nonEmptyLines = resultText.split('\n').filter((l) => l.trim()).length;
  if (name === 'Grep' || name === 'Glob')
    return `${nonEmptyLines} match${nonEmptyLines !== 1 ? 'es' : ''}`;
  if (name === 'Bash')
    return nonEmptyLines > 0 ? `${nonEmptyLines} lines` : '✓ ran';
  if (name === 'Read') return `${nonEmptyLines} lines`;
  if (name === 'WebSearch' || name === 'WebFetch')
    return nonEmptyLines > 0 ? `${nonEmptyLines} lines` : '✓';
  return nonEmptyLines > 0 ? `${nonEmptyLines} lines` : '✓';
}

function formatInput(name: string, input: Record<string, unknown>): string {
  if (name === 'Bash') return String(input.command || '');
  if (name === 'Read') return String(input.file_path || '');
  if (name === 'Write')
    return `${input.file_path}\n\n${String(input.content || '').slice(0, 300)}${String(input.content || '').length > 300 ? '…' : ''}`;
  if (name === 'Grep')
    return `pattern: ${input.pattern}\npath: ${input.path || '(all)'}`;
  if (name === 'Glob') return String(input.pattern || '');
  if (name === 'Agent' || name === 'Task')
    return String(input.prompt || input.description || '');
  return JSON.stringify(input, null, 2);
}
