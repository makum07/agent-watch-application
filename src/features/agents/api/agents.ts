import type { ParsedMessage } from '@/lib/parser/jsonl-parser';
import type { ArtifactRow } from '../types/agent-artifact';
import type { AgentContextEntry } from '../types/agent-context';

export async function fetchAgentArtifacts(sessionId: string, agentId: string): Promise<ArtifactRow[]> {
  const d = await fetch(`/api/v2/sessions/${sessionId}/agents/${agentId}/artifacts`).then(r => r.json());
  return d.artifacts ?? [];
}

export type FileContentResult = { ok: true; content: string } | { ok: false; error: string };

/** Reads a file the session touched; a server error comes back as `{ ok: false }`, a network error rejects. */
export async function fetchSessionFile(sessionId: string, filePath: string): Promise<FileContentResult> {
  const r = await fetch(`/api/v2/sessions/${sessionId}/file?path=${encodeURIComponent(filePath)}`);
  const d = await r.json();
  return r.ok ? { ok: true, content: d.content } : { ok: false, error: d.error || `HTTP ${r.status}` };
}

/** Resolves to null when the server returns no graph. */
export async function fetchContextGraph(sessionId: string): Promise<Record<string, AgentContextEntry> | null> {
  const data = await fetch(`/api/v2/sessions/${sessionId}/context-graph`).then(r => r.json());
  return data.graph ?? null;
}

export interface AgentMessagesPage {
  messages: ParsedMessage[];
  total: number;
  hasMore: boolean;
  page: number;
}

export async function fetchAgentMessages(sessionId: string, agentId: string, page: number, limit: number): Promise<AgentMessagesPage> {
  const res = await fetch(`/api/v2/sessions/${sessionId}/agent-messages?agentId=${agentId}&page=${page}&limit=${limit}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
