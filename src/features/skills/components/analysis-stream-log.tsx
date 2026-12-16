'use client';

import { useState, useEffect, useRef } from 'react';
import {
  ChevronRight,
  Loader2,
  Brain,
  Terminal,
  Wrench,
  Eye,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/shared/markdown-renderer';
import { cn } from '@/lib/utils';
import type { StreamEntry } from '@/types/feedback';

function getToolSummaryText(
  toolName: string,
  toolInput: Record<string, unknown>,
): string {
  if (toolName === 'Bash') return String(toolInput?.command ?? '').slice(0, 80);
  if (toolName === 'Read')
    return String(toolInput?.file_path ?? '')
      .split(/[/\\]/)
      .slice(-2)
      .join('/');
  if (toolName === 'Edit')
    return (
      String(toolInput?.file_path ?? '')
        .split(/[/\\]/)
        .slice(-2)
        .join('/') + ' (edit)'
    );
  if (toolName === 'Write')
    return (
      String(toolInput?.file_path ?? '')
        .split(/[/\\]/)
        .slice(-2)
        .join('/') + ' (write)'
    );
  if (toolName === 'Grep')
    return `"${String(toolInput?.pattern ?? '').slice(0, 40)}"`;
  if (toolName === 'Glob') return String(toolInput?.pattern ?? '').slice(0, 40);
  if (toolName === 'Agent')
    return String(toolInput?.description ?? toolInput?.prompt ?? '').slice(
      0,
      60,
    );
  return JSON.stringify(toolInput).slice(0, 60);
}

function formatToolInput(
  toolName: string,
  toolInput: Record<string, unknown>,
): string {
  if (toolName === 'Bash') return String(toolInput?.command ?? '');
  if (toolName === 'Read') return String(toolInput?.file_path ?? '');
  if (toolName === 'Edit') {
    const fp = String(toolInput?.file_path ?? '');
    const old = String(toolInput?.old_string ?? '');
    const nw = String(toolInput?.new_string ?? '');
    return `File: ${fp}\n\n--- old\n${old}\n+++ new\n${nw}`;
  }
  if (toolName === 'Write') {
    const fp = String(toolInput?.file_path ?? '');
    const content = String(toolInput?.content ?? '');
    return `File: ${fp}\n\n${content.slice(0, 2000)}${content.length > 2000 ? '\n...(truncated)' : ''}`;
  }
  if (toolName === 'Grep')
    return `pattern: ${toolInput?.pattern ?? ''}\npath: ${toolInput?.path ?? '.'}`;
  return JSON.stringify(toolInput, null, 2);
}

export function StreamLog({
  entries,
  isLive = false,
}: {
  entries: StreamEntry[];
  isLive?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isLive)
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
  }, [entries.length, isLive]);

  if (entries.length === 0 && isLive) {
    return (
      <div className="flex items-center gap-2 text-[11px] text-[var(--aw-blue)]">
        <Loader2 className="h-3 w-3 animate-spin" /> Starting analysis...
      </div>
    );
  }

  if (entries.length === 0) return null;

  const resultMap = new Map<string, StreamEntry>();
  for (const e of entries) {
    if (e.kind === 'tool_result' && e.toolUseId) {
      resultMap.set(e.toolUseId, e);
    }
  }

  return (
    <div
      ref={scrollRef}
      className={cn(
        'overflow-y-auto pr-0.5',
        isLive ? 'max-h-[500px]' : 'max-h-[600px]',
      )}
    >
      {entries.map((entry) => {
        if (entry.kind === 'system') {
          return (
            <div
              key={entry.id}
              className="flex items-center gap-1.5 py-0.5 text-[9px] text-[var(--aw-text-4)]"
            >
              <Terminal className="h-2.5 w-2.5 shrink-0" />
              <span>{entry.text}</span>
            </div>
          );
        }

        if (entry.kind === 'thinking') {
          return <ThinkingEntry key={entry.id} entry={entry} />;
        }

        if (entry.kind === 'tool_use') {
          const result = entry.toolUseId
            ? resultMap.get(entry.toolUseId)
            : undefined;
          return <ToolCallEntry key={entry.id} entry={entry} result={result} />;
        }

        if (entry.kind === 'tool_result') {
          if (entry.toolUseId && resultMap.has(entry.toolUseId)) return null;
          const isError = entry.isError;
          const content = entry.content ?? '';
          return (
            <div key={entry.id} className="ml-4 py-0.5">
              <div
                className={cn(
                  'text-[9px] font-mono rounded px-1.5 py-0.5 max-h-16 overflow-y-auto',
                  isError
                    ? 'text-[var(--aw-red-bright)]'
                    : 'text-[var(--aw-text-4)]',
                )}
              >
                {content.length > 200 ? content.slice(0, 200) + '…' : content}
              </div>
            </div>
          );
        }

        if (entry.kind === 'text') {
          return <TextEntry key={entry.id} entry={entry} />;
        }

        return null;
      })}
      {isLive && (
        <div className="flex items-center gap-2 text-[10px] text-[var(--aw-blue)] pt-1">
          <Loader2 className="h-3 w-3 animate-spin" /> Processing...
        </div>
      )}
    </div>
  );
}

function ThinkingEntry({ entry }: { entry: StreamEntry }) {
  const [expanded, setExpanded] = useState(false);
  const text = entry.text ?? '';
  const hasContent = text.length > 0 && text !== 'Thinking...';
  const preview = hasContent
    ? text.slice(0, 100) + (text.length > 100 ? '…' : '')
    : 'Thinking...';

  return (
    <div className="group">
      <button
        className="w-full flex items-center gap-1.5 px-1.5 py-1 hover:bg-[var(--aw-bg-2)]/30 rounded transition-colors text-left"
        onClick={() => hasContent && setExpanded((v) => !v)}
      >
        <Brain className="h-2.5 w-2.5 text-[var(--aw-text-4)] shrink-0" />
        <span className="text-[9px] text-[var(--aw-text-4)]">thinking</span>
        <span className="text-[9px] text-[var(--aw-text-4)] italic truncate flex-1 opacity-70">
          {preview}
        </span>
        {hasContent && (
          <ChevronRight
            className={cn(
              'h-2 w-2 text-[var(--aw-text-4)] shrink-0 transition-transform opacity-0 group-hover:opacity-100',
              expanded && 'rotate-90',
            )}
          />
        )}
      </button>
      {expanded && hasContent && (
        <div className="ml-4 mt-0.5 mb-1">
          <pre className="text-[9px] text-[var(--aw-text-3)] font-mono whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed bg-[var(--aw-bg-0)] rounded px-2 py-1.5 border border-[var(--aw-bg-2)]">
            {text}
          </pre>
        </div>
      )}
    </div>
  );
}

function ToolCallEntry({
  entry,
  result,
}: {
  entry: StreamEntry;
  result?: StreamEntry;
}) {
  const [expanded, setExpanded] = useState(false);
  const toolName = entry.toolName ?? 'Unknown';
  const toolInput = entry.toolInput ?? {};
  const summary = getToolSummaryText(toolName, toolInput);

  const resultContent = result?.content ?? '';
  const isError = result?.isError ?? false;

  const resultBadge = isError ? 'error' : result ? 'ok' : null;

  const ToolIcon =
    toolName === 'Bash'
      ? Terminal
      : toolName === 'Read'
        ? Eye
        : toolName === 'Edit' || toolName === 'Write'
          ? Wrench
          : toolName === 'Grep' || toolName === 'Glob'
            ? Eye
            : Wrench;

  return (
    <div className="group">
      <button
        className="w-full flex items-center gap-1.5 px-1.5 py-1 hover:bg-[var(--aw-bg-2)]/30 rounded transition-colors text-left"
        onClick={() => setExpanded((v) => !v)}
      >
        <ToolIcon className="h-2.5 w-2.5 shrink-0 text-[var(--aw-text-4)]" />
        <span className="text-[9px] font-medium text-[var(--aw-text-3)]">
          {toolName}
        </span>
        <span className="text-[9px] text-[var(--aw-text-4)] font-mono truncate flex-1">
          {summary}
        </span>
        {resultBadge && (
          <span
            className={cn(
              'text-[8px] px-1 py-0.5 rounded shrink-0',
              isError
                ? 'text-[var(--aw-red-bright)]'
                : 'text-[var(--aw-text-4)]',
            )}
          >
            {resultBadge}
          </span>
        )}
        <ChevronRight
          className={cn(
            'h-2 w-2 text-[var(--aw-text-4)] shrink-0 transition-transform opacity-0 group-hover:opacity-100',
            expanded && 'rotate-90 opacity-100',
          )}
        />
      </button>

      {expanded && (
        <div className="ml-4 mt-0.5 mb-1 space-y-1.5">
          <div>
            <div className="text-[8px] text-[var(--aw-text-4)] uppercase tracking-wider mb-0.5">
              Input
            </div>
            <pre className="text-[9px] font-mono text-[var(--aw-text-2)] bg-[var(--aw-bg-0)] rounded p-1.5 overflow-x-auto max-h-32 whitespace-pre-wrap leading-relaxed border border-[var(--aw-bg-2)]">
              {formatToolInput(toolName, toolInput)}
            </pre>
          </div>
          {result && (
            <div>
              <div
                className={cn(
                  'text-[8px] uppercase tracking-wider mb-0.5',
                  isError
                    ? 'text-[var(--aw-red-bright)]'
                    : 'text-[var(--aw-text-4)]',
                )}
              >
                {isError ? 'Error' : 'Output'}
              </div>
              <pre
                className={cn(
                  'text-[9px] font-mono rounded p-1.5 overflow-x-auto max-h-32 whitespace-pre-wrap leading-relaxed border',
                  isError
                    ? 'text-[var(--aw-red-bright)] bg-[var(--aw-red)]/5 border-[var(--aw-red)]/20'
                    : 'text-[var(--aw-text-2)] bg-[var(--aw-bg-0)] border-[var(--aw-bg-2)]',
                )}
              >
                {resultContent.length > 2000
                  ? resultContent.slice(0, 2000) + '\n...(truncated)'
                  : resultContent || '(empty)'}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TextEntry({ entry }: { entry: StreamEntry }) {
  const text = entry.text ?? '';
  const isLong = text.length > 500;

  return (
    <div className="rounded-md border-l-2 border-l-[var(--aw-blue)] bg-[var(--aw-bg-0)] px-3 py-2 my-1">
      <div
        className={cn(
          'text-[11px] text-[var(--aw-text-0)] leading-relaxed',
          isLong && 'max-h-[500px] overflow-y-auto',
        )}
      >
        <MarkdownRenderer content={text} size="sm" />
      </div>
    </div>
  );
}
