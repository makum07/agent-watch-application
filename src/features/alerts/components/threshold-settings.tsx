'use client';

import { useEffect, useState } from 'react';
import * as settingsApi from '../api/alert-settings';

export function ThresholdSettings({ onSaved }: { onSaved: () => void }) {
  const [costThreshold, setCostThreshold] = useState<string>('');
  const [durationHours, setDurationHours] = useState<string>('');
  const [webhookUrl, setWebhookUrl] = useState<string>('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    settingsApi.fetchAlertSettings()
      .then(s => {
        setCostThreshold(String(s.costThreshold));
        setDurationHours(String(s.durationHours));
        setWebhookUrl(s.webhookUrl);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  async function save() {
    setSaving(true);
    await settingsApi.saveAlertSettings({
      costThreshold: parseFloat(costThreshold) || 0,
      durationHours: parseFloat(durationHours) || 0,
      webhookUrl: webhookUrl.trim(),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!loaded) return null;

  return (
    <div className="border border-border rounded-lg p-4 bg-muted/20 space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1.5">
            Cost threshold ($)
          </label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={costThreshold}
            onChange={e => setCostThreshold(e.target.value)}
            className="w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="5"
          />
          <p className="text-[10px] text-muted-foreground mt-1">Alert when session cost exceeds this. 0 = disabled.</p>
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1.5">
            Duration threshold (hours)
          </label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={durationHours}
            onChange={e => setDurationHours(e.target.value)}
            className="w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="0"
          />
          <p className="text-[10px] text-muted-foreground mt-1">Alert when session runs longer than this. 0 = disabled.</p>
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-muted-foreground block mb-1.5">
          Teams webhook URL
        </label>
        <input
          type="url"
          value={webhookUrl}
          onChange={e => setWebhookUrl(e.target.value)}
          className="w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
          placeholder="https://prod-XX.westeurope.logic.azure.com/..."
        />
        <p className="text-[10px] text-muted-foreground mt-1">
          Power Automate webhook for Teams notifications. Leave empty to disable.
        </p>
      </div>
      <div className="flex items-center justify-end gap-2">
        {saved && <span className="text-xs text-green-500">Saved</span>}
        <button
          onClick={save}
          disabled={saving}
          className="text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}
