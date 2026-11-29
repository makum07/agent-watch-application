// Threshold settings are stored as user preferences on the server.

export interface AlertSettings {
  costThreshold: number;
  durationHours: number;
  webhookUrl: string;
}

export async function fetchAlertSettings(): Promise<AlertSettings> {
  const d = await fetch('/api/v2/preferences').then(r => r.json());
  return {
    costThreshold: d.alertCostThreshold ?? 5,
    durationHours: d.alertDurationThresholdHours ?? 0,
    webhookUrl: d.teamsWebhookUrl ?? '',
  };
}

function putPreference(key: string, value: unknown) {
  return fetch(`/api/v2/preferences/${key}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  });
}

export async function saveAlertSettings(settings: AlertSettings): Promise<void> {
  await Promise.all([
    putPreference('alertCostThreshold', settings.costThreshold),
    putPreference('alertDurationThresholdHours', settings.durationHours),
    putPreference('teamsWebhookUrl', settings.webhookUrl),
  ]);
}
