'use client';

import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { HeartPulse, Save } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SelfHealingMode } from '@/types/skills';
import {
  updateSkillConfigInputSchema,
  useUpdateSkillConfig,
  type UpdateSkillConfigInput,
} from '../api/update-skill-config';
import { ErrorBanner } from './error-banner';

interface SelfHealingConfigProps {
  skillId: string;
  sourceId?: string;
  enabled: boolean;
  mode: SelfHealingMode;
  threshold: number;
}

// Labels the feature as still-maturing without blocking configuration —
// flip to false once it's no longer considered early/preview.
const COMING_SOON = true;

const MODES: Array<{
  value: SelfHealingMode;
  label: string;
  description: string;
}> = [
  {
    value: 'analysis_only',
    label: 'Analysis Only',
    description: 'Generates report for manual review',
  },
  {
    value: 'analysis_and_fix',
    label: 'Analysis + Fix',
    description: 'Generates report and fix prompt for review',
  },
  {
    value: 'fully_automatic',
    label: 'Fully Automatic',
    description: 'Auto-generates and applies improvements',
  },
];

export function SelfHealingConfig({
  skillId,
  sourceId,
  enabled,
  mode,
  threshold,
}: SelfHealingConfigProps) {
  // `values` keeps the form on the saved settings; after a save the refetch resets it clean.
  const form = useForm<UpdateSkillConfigInput>({
    resolver: zodResolver(updateSkillConfigInputSchema),
    values: {
      selfHealingEnabled: enabled,
      selfHealingMode: mode,
      selfHealingThreshold: threshold,
    },
  });
  const localEnabled = useWatch({
    control: form.control,
    name: 'selfHealingEnabled',
  });
  const localMode = useWatch({
    control: form.control,
    name: 'selfHealingMode',
  });
  const update = useUpdateSkillConfig();

  const handleSave = form.handleSubmit((data) =>
    update.mutate({ skillId, sourceId, data }),
  );

  return (
    <div className="rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <HeartPulse
            className={cn(
              'h-4 w-4',
              localEnabled ? 'text-green-400' : 'text-[var(--aw-text-4)]',
            )}
          />
          <span className="text-sm font-medium text-[var(--aw-text-0)]">
            Self-Healing
          </span>
          {COMING_SOON && (
            <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--aw-purple-light)]/15 text-[var(--aw-purple-light)]">
              Coming soon
            </span>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={localEnabled}
          aria-label="Self-healing"
          onClick={() =>
            form.setValue('selfHealingEnabled', !localEnabled, {
              shouldDirty: true,
            })
          }
          className={cn(
            'relative h-5 w-9 rounded-full transition-colors',
            localEnabled ? 'bg-green-500' : 'bg-[var(--aw-bg-3)]',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform',
              localEnabled ? 'left-[18px]' : 'left-0.5',
            )}
          />
        </button>
      </div>

      {localEnabled && (
        <div className="space-y-4">
          <div>
            <label className="text-xs text-[var(--aw-text-2)] block mb-2">
              Mode
            </label>
            <div className="space-y-2">
              {MODES.map((m) => (
                <label
                  key={m.value}
                  className={cn(
                    'flex items-start gap-2 p-2 rounded cursor-pointer transition-colors',
                    localMode === m.value
                      ? 'bg-[var(--aw-bg-2)]'
                      : 'hover:bg-[var(--aw-bg-2)]/50',
                  )}
                >
                  <input
                    type="radio"
                    value={m.value}
                    {...form.register('selfHealingMode')}
                    className="mt-0.5 accent-[var(--aw-blue)]"
                  />
                  <div>
                    <div className="text-xs font-medium text-[var(--aw-text-0)]">
                      {m.label}
                    </div>
                    <div className="text-[11px] text-[var(--aw-text-2)]">
                      {m.description}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--aw-text-2)] block mb-1">
              Trigger threshold (executions since last cycle)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              {...form.register('selfHealingThreshold', {
                setValueAs: (v) => Math.max(1, parseInt(v) || 5),
              })}
              className="w-20 text-xs px-2 py-1.5 rounded bg-[var(--aw-bg-0)] border border-[var(--aw-bg-3)] text-[var(--aw-text-0)]"
            />
          </div>
        </div>
      )}

      {update.error && (
        <div className="mt-4">
          <ErrorBanner
            message={update.error.message}
            onDismiss={() => update.reset()}
          />
        </div>
      )}

      {form.formState.isDirty && (
        <button
          onClick={handleSave}
          disabled={update.isPending}
          className="mt-4 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] text-white transition-colors font-medium disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {update.isPending ? 'Saving...' : 'Save Configuration'}
        </button>
      )}
    </div>
  );
}
