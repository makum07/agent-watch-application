import type { ParsedMessage } from '@/lib/parser/jsonl-parser';
import type { ArtifactRow } from '../types/agent-artifact';
import type { AgentContextEntry } from '../types/agent-context';

export async function fetchAgentArtifacts(sessionId: string, agentId: string): Promise<ArtifactRow[]> {
  const d = await fetch(`/api/v2/sessions/${sessionId}/agents/${agentId}/artifacts`).then(r => r.json());
  return d.artifacts ?? [];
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
