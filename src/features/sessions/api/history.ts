import type { SessionHistory, SessionSearchResult } from '@/types/history';

function activeSourceId(): string | undefined {
  return document.cookie.split(';').map(c => c.trim())
    .find(c => c.startsWith('aw-source='))?.split('=')[1];
}

function historyUrl(sessionId: string): string {
  const sourceId = activeSourceId();
  return `/api/v2/history/${sessionId}${sourceId ? `?source=${sourceId}` : ''}`;
}

/** Resolves to null when the session has no history row yet. */
export async function fetchSessionHistory(sessionId: string): Promise<SessionHistory | null> {
  const res = await fetch(historyUrl(sessionId));
  return res.ok ? res.json() : null;
}

/** Rejects only on a network failure, which callers use to roll back an optimistic toggle. */
export async function setSessionFlag(sessionId: string, field: 'isPinned' | 'isFavorite', value: boolean): Promise<void> {
  await fetch(historyUrl(sessionId), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [field]: value }),
  });
}

/** Resolves to null when the search request fails. */
export async function searchSessionHistory(query: string, limit: number): Promise<SessionSearchResult[] | null> {
  const res = await fetch(`/api/v2/history?q=${encodeURIComponent(query)}&limit=${limit}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.sessions || [];
}
