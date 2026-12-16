'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  useAlertSettings,
  type AlertSettings,
} from '../api/get-alert-settings';
import {
  updateAlertSettingsInputSchema,
  useUpdateAlertSettings,
  type UpdateAlertSettingsFormValues,
  type UpdateAlertSettingsInput,
} from '../api/update-alert-settings';

export function ThresholdSettings({ onSaved }: { onSaved: () => void }) {
  const settingsQuery = useAlertSettings();

  // Before this loads (or if it fails) the form starts empty, as it did before.
  if (settingsQuery.isPending) return null;
  return (
    <ThresholdSettingsForm initial={settingsQuery.data} onSaved={onSaved} />
  );
}

function toFormValues(
  settings: AlertSettings | undefined,
): UpdateAlertSettingsFormValues {
  return {
    costThreshold: settings ? String(settings.costThreshold) : '',
    durationHours: settings ? String(settings.durationHours) : '',
    webhookUrl: settings?.webhookUrl ?? '',
  };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- onSaved is part of the public props but unused today
function ThresholdSettingsForm({
  initial,
  onSaved,
}: {
  initial: AlertSettings | undefined;
  onSaved: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const form = useForm<
    UpdateAlertSettingsFormValues,
    unknown,
    UpdateAlertSettingsInput
  >({
    resolver: zodResolver(updateAlertSettingsInputSchema),
    defaultValues: toFormValues(initial),
  });
  const updateSettings = useUpdateAlertSettings({
    mutationConfig: {
      onSuccess: () => {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      },
    },
  });

  return (
    <form
      onSubmit={form.handleSubmit((data) => updateSettings.mutate({ data }))}
      className="border border-border rounded-lg p-4 bg-muted/20 space-y-4"
    >
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="alert-cost-threshold"
            className="text-xs font-medium text-muted-foreground block mb-1.5"
          >
            Cost threshold ($)
          </label>
          <input
            id="alert-cost-threshold"
            type="number"
            min="0"
            step="0.5"
            {...form.register('costThreshold')}
            className="w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="5"
          />
          <p className="text-[10px] text-muted-foreground mt-1">
            Alert when session cost exceeds this. 0 = disabled.
          </p>
        </div>
        <div>
          <label
            htmlFor="alert-duration-threshold"
            className="text-xs font-medium text-muted-foreground block mb-1.5"
          >
            Duration threshold (hours)
          </label>
          <input
            id="alert-duration-threshold"
            type="number"
            min="0"
            step="0.5"
            {...form.register('durationHours')}
            className="w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="0"
          />
          <p className="text-[10px] text-muted-foreground mt-1">
            Alert when session runs longer than this. 0 = disabled.
          </p>
        </div>
      </div>
      <div>
        <label
          htmlFor="alert-webhook-url"
          className="text-xs font-medium text-muted-foreground block mb-1.5"
        >
          Teams webhook URL
        </label>
        <input
          id="alert-webhook-url"
          type="url"
          {...form.register('webhookUrl')}
          className="w-full px-3 py-1.5 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
          placeholder="https://prod-XX.westeurope.logic.azure.com/..."
        />
        <p className="text-[10px] text-muted-foreground mt-1">
          Power Automate webhook for Teams notifications. Leave empty to
          disable.
        </p>
      </div>
      <div className="flex items-center justify-end gap-2">
        {saved && <span className="text-xs text-green-500">Saved</span>}
        <button
          type="submit"
          disabled={updateSettings.isPending}
          className="text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          {updateSettings.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
