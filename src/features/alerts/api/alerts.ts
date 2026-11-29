import type { ThresholdAlert } from '@/types/events';

export async function fetchAlerts(limit: number): Promise<{ alerts: ThresholdAlert[]; activeCount: number }> {
  const d = await fetch(`/api/v2/alerts?limit=${limit}`).then(r => r.json());
  return { alerts: d.alerts ?? [], activeCount: d.activeCount ?? 0 };
}

export async function dismissAlert(id: string): Promise<void> {
  await fetch(`/api/v2/alerts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'dismissed' }),
  });
}
