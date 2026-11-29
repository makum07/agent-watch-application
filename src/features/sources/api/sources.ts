import type { SourceStatus } from '../types/source-status';

async function readSources(res: Response, fallbackError: string): Promise<SourceStatus[]> {
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? fallbackError);
  return data.sources ?? [];
}

export async function fetchSources(): Promise<SourceStatus[]> {
  return readSources(await fetch('/api/v2/sources'), 'Failed to load sources');
}

export async function addSource(label: string, path: string): Promise<SourceStatus[]> {
  const res = await fetch('/api/v2/sources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label, path }),
  });
  return readSources(res, 'Failed to add source');
}

export async function removeSource(id: string): Promise<SourceStatus[]> {
  return readSources(await fetch(`/api/v2/sources/${id}`, { method: 'DELETE' }), 'Failed to remove source');
}
