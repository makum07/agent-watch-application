import type { ExecutionFacts, ToolTimelineEntry } from '@/types/analytics';
import type { SearchResult } from '@/types/session';
import type { WorkflowInfo } from '../server/workflow-parser';
import type { SessionArtifactRow } from '../types/session-artifact';

export async function fetchSessionAnalytics(sessionId: string): Promise<ExecutionFacts> {
  const r = await fetch(`/api/v2/sessions/${sessionId}/analytics`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** An HTTP error resolves to an empty timeline. */
export async function fetchToolTimeline(sessionId: string, agentId: string): Promise<ToolTimelineEntry[]> {
  const r = await fetch(`/api/v2/sessions/${sessionId}/agents/${agentId}/tool-timeline`);
  return r.ok ? r.json() : [];
}

export async function fetchWorkflows(sessionId: string): Promise<WorkflowInfo[]> {
  const data = await fetch(`/api/v2/sessions/${sessionId}/workflow`).then(r => r.json());
  return data.workflows ?? [];
}

export async function fetchSessionArtifacts(sessionId: string): Promise<SessionArtifactRow[]> {
  const d = await fetch(`/api/v2/sessions/${sessionId}/artifacts`).then(r => r.json());
  return d.artifacts ?? [];
}

export interface SessionSearchFilters {
  roles: string[];
  agentTypes: string[];
}

/** Searches every agent's messages in a session; rejects with the server's error message. */
export async function searchSessionMessages(
  sessionId: string,
  query: string,
  filters: SessionSearchFilters,
): Promise<{ results: SearchResult[]; total: number }> {
  const params = new URLSearchParams({ q: query, limit: '100' });
  filters.roles.forEach(r => params.append('roles', r));
  filters.agentTypes.forEach(t => params.append('agentTypes', t));
  const data = await fetch(`/api/v2/sessions/${sessionId}/search?${params}`).then(r => r.json());
  if (data.error) throw new Error(data.error);
  return { results: data.results ?? [], total: data.total ?? 0 };
}
