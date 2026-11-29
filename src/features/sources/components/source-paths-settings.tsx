'use client';

import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { Plus, X, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  createSourceInputSchema,
  useCreateSource,
  type CreateSourceInput,
} from '../api/create-source';
import { useDeleteSource } from '../api/delete-source';
import { useSources } from '../api/get-sources';
import { writeActiveSourceCookie } from '../utils/active-source-cookie';

function readSourceCookie(): string | undefined {
  const match = document.cookie.match(/(?:^|; )aw-source=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

export function SourcePathsSettings({ onClose }: { onClose?: () => void }) {
  const sourcesQuery = useSources();
  const sources = sourcesQuery.data ?? [];
  const router = useRouter();

  const form = useForm<CreateSourceInput>({
    resolver: zodResolver(createSourceInputSchema),
    defaultValues: { label: '', path: '' },
  });
  const [newLabel, newPath] = useWatch({
    control: form.control,
    name: ['label', 'path'],
  });

  // Prefill the add-source path with the default/first source's path so
  // the user only has to tweak it (e.g. swap in a WSL UNC prefix) rather
  // than type a full path from scratch.
  const firstPath = sources[0]?.path;
  useEffect(() => {
    if (firstPath && !form.getValues('path')) form.setValue('path', firstPath);
  }, [firstPath, form]);

  const createSource = useCreateSource({
    mutationConfig: {
      onSuccess: (list) => form.reset({ label: '', path: list[0]?.path ?? '' }),
    },
  });

  const deleteSource = useDeleteSource({
    mutationConfig: {
      onSuccess: (list, { sourceId }) => {
        if (readSourceCookie() !== sourceId) return;
        const fallbackId = list[0]?.id;
        if (fallbackId) {
          writeActiveSourceCookie(fallbackId);
          window.dispatchEvent(
            new CustomEvent('aw-source-changed', { detail: fallbackId }),
          );
        }
        router.refresh();
      },
    },
  });

  const error = createSource.error ?? deleteSource.error;

  if (sourcesQuery.isPending) return null;

  return (
    <div className="border border-[var(--aw-bg-3)] rounded-lg p-4 bg-[var(--aw-bg-1)] space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-[var(--aw-text-0)]">
            Data sources
          </h3>
          <p className="text-[11px] text-[var(--aw-text-2)] mt-0.5">
            Paths to `.claude` folders AgentWatch reads sessions/skills from —
            add one per system (native, WSL, Claude Desktop, etc.) and switch
            between them from the source selector above.
          </p>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            title="Close"
            className="p-1 rounded hover:bg-[var(--aw-bg-2)] text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        {sources.map((s) => (
          <div
            key={s.id}
            className="flex items-center gap-2 px-2.5 py-2 rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)]"
          >
            {s.available ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--aw-green)] shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 text-[var(--aw-orange-bright)] shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[var(--aw-text-0)]">
                {s.label}
              </div>
              <div
                className="text-[11px] font-mono text-[var(--aw-text-2)] truncate"
                title={s.path}
              >
                {s.path}
              </div>
            </div>
            {!s.available && (
              <span className="text-[10px] text-[var(--aw-orange-bright)] shrink-0">
                not found
              </span>
            )}
            {s.removable && (
              <button
                onClick={() => deleteSource.mutate({ sourceId: s.id })}
                title="Remove source"
                className="p-1 rounded hover:bg-[var(--aw-bg-2)] text-[var(--aw-text-2)] hover:text-[var(--aw-red-bright)] transition-colors shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={form.handleSubmit((data) => createSource.mutate({ data }))}
        className="flex items-end gap-2 pt-1"
      >
        <div className="w-40">
          <label
            htmlFor="source-label"
            className="text-[10px] text-[var(--aw-text-2)] block mb-1"
          >
            Label
          </label>
          <input
            id="source-label"
            {...form.register('label')}
            placeholder="WSL Ubuntu"
            className="w-full px-2 py-1.5 text-xs rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)] text-[var(--aw-text-0)] focus:outline-none focus:ring-1 focus:ring-[var(--aw-blue)]"
          />
        </div>
        <div className="flex-1">
          <label
            htmlFor="source-path"
            className="text-[10px] text-[var(--aw-text-2)] block mb-1"
          >
            Path to `.claude` folder
          </label>
          <input
            id="source-path"
            {...form.register('path')}
            placeholder="//wsl.localhost/Ubuntu-24.04/home/you/.claude"
            className="w-full px-2 py-1.5 text-xs font-mono rounded border border-[var(--aw-bg-3)] bg-[var(--aw-bg-0)] text-[var(--aw-text-0)] focus:outline-none focus:ring-1 focus:ring-[var(--aw-blue)]"
          />
        </div>
        <button
          type="submit"
          disabled={
            createSource.isPending || !newLabel?.trim() || !newPath?.trim()
          }
          className="flex items-center gap-1 text-xs px-3 py-1.5 rounded bg-[var(--aw-blue)] hover:opacity-90 text-white transition-opacity disabled:opacity-50 shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </form>

      {error && (
        <p className="text-[11px] text-[var(--aw-red-bright)]">
          {error.message}
        </p>
      )}
    </div>
  );
}
