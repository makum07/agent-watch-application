'use client';

import Link from 'next/link';
import { TerminalSquare, MessageSquare } from 'lucide-react';
import { parseSessionTitle, MIN_TITLE_LEN } from '@/lib/utils';
import type { SessionHistory } from '@/types/history';
import { SessionCard } from './session-card';
import { LocalDate } from './local-date';

export type PanelSession =
  | { kind: 'history'; data: SessionHistory }
  | {
      kind: 'discovered';
      id: string;
      lastModified: string;
      label: string;
      isCommand: boolean;
    };

export interface FirstUserMessageInfo {
  title: string | null;
  isCommand: boolean;
}

export function getTimestamp(s: PanelSession): number {
  return s.kind === 'history'
    ? new Date(s.data.lastOpened).getTime()
    : new Date(s.lastModified).getTime();
}

export function groupByRecency(sessions: PanelSession[]) {
  const now = Date.now();
  const DAY = 86_400_000;
  const today: PanelSession[] = [];
  const week: PanelSession[] = [];
  const older: PanelSession[] = [];
  for (const s of sessions) {
    const diff = now - getTimestamp(s);
    if (diff < DAY) today.push(s);
    else if (diff < 7 * DAY) week.push(s);
    else older.push(s);
  }
  return { today, week, older };
}

function PanelSessionCard({
  session,
  msgMap,
  projectNameMap,
}: {
  session: PanelSession;
  msgMap: Map<string, FirstUserMessageInfo>;
  projectNameMap: Map<string, string>;
}) {
  if (session.kind === 'history') {
    const info = msgMap.get(session.data.sessionId);
    // Old history rows can have a title that was truncated mid-XML-tag by a since-fixed
    // bug (raw <command-name>/<local-command-caveat> wrappers cut off before their closing
    // tag), or a stale bare `/model`/`/clear` cached before the too-short-title skip-ahead
    // existed — neither can be cleanly recovered after the fact. Re-derive from the JSONL
    // instead — it's already recomputed fresh on every page load for the sidebar list.
    const isTainted = session.data.title.includes('<');
    const isTooShort = session.data.title.trim().length < MIN_TITLE_LEN;
    const titleOverride = isTainted || isTooShort ? info?.title : undefined;
    // Same story for project names: rows ingested before real-cwd resolution was added
    // still have the lossy dash-decoded slug baked into session_history.project.
    const projectOverride = projectNameMap.get(session.data.sessionId);
    return (
      <SessionCard
        session={session.data}
        titleOverride={titleOverride ?? undefined}
        projectOverride={projectOverride}
        // The displayed title can be an AI-generated summary of the whole session (or a
        // later message, if the first was too short) — whether this was a slash-command
        // session must come from the actual first message, not from that display text.
        isCommandOverride={info?.isCommand}
      />
    );
  }
  const { text: title } = parseSessionTitle(session.label);
  const isCommand = session.isCommand;
  return (
    <Link href={`/session/${session.id}/workspace`}>
      <div className="p-4 rounded-md border border-[var(--aw-bg-3)] bg-card hover:bg-[var(--aw-bg-5)] transition-colors cursor-pointer group">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-1.5 min-w-0 flex-1">
            {isCommand ? (
              <TerminalSquare className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[var(--aw-purple)]" />
            ) : (
              <MessageSquare className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[var(--aw-text-3)]" />
            )}
            <div className="text-sm font-medium leading-tight line-clamp-2 group-hover:text-foreground text-[var(--aw-text-1)]">
              {title || 'Untitled session'}
            </div>
          </div>
          {isCommand && (
            <span className="shrink-0 text-[10px] uppercase tracking-wide font-medium text-[var(--aw-purple)] bg-[var(--aw-purple)]/10 px-1.5 py-0.5 rounded">
              Command
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-2 text-[11px] text-[var(--aw-text-3)]">
          <LocalDate iso={session.lastModified} />
          <span>·</span>
          <span>not opened yet</span>
        </div>
      </div>
    </Link>
  );
}

export function SessionGroup({
  label,
  sessions,
  msgMap,
  projectNameMap,
}: {
  label: string;
  sessions: PanelSession[];
  msgMap: Map<string, FirstUserMessageInfo>;
  projectNameMap: Map<string, string>;
}) {
  if (sessions.length === 0) return null;
  return (
    <div>
      <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2">
        {label}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 mb-6">
        {sessions.map((s) => (
          <PanelSessionCard
            key={s.kind === 'history' ? s.data.sessionId : s.id}
            session={s}
            msgMap={msgMap}
            projectNameMap={projectNameMap}
          />
        ))}
      </div>
    </div>
  );
}
