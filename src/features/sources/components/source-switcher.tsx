'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import * as sourcesApi from '../api/sources';
import type { SourceStatus } from '../types/source-status';
import { writeActiveSourceCookie } from '../utils/active-source-cookie';

export function SourceSwitcher({ initialSourceId }: { initialSourceId: string }) {
  const [activeId, setActiveId] = useState(initialSourceId);
  const [sources, setSources] = useState<SourceStatus[]>([]);
  const router = useRouter();

  useEffect(() => {
    const load = () => {
      sourcesApi.fetchSources()
        .then(setSources)
        .catch(() => {});
    };
    load();
    window.addEventListener('aw-sources-changed', load);
    return () => window.removeEventListener('aw-sources-changed', load);
  }, []);

  if (sources.length <= 1) return null;

  function switchSource(id: string) {
    if (id === activeId) return;
    writeActiveSourceCookie(id);
    setActiveId(id);
    window.dispatchEvent(new CustomEvent('aw-source-changed', { detail: id }));
    router.refresh();
  }

  return (
    <div className="flex items-center gap-0.5 rounded-md border border-border bg-muted/20 p-0.5">
      {sources.map(s => (
        <button
          key={s.id}
          onClick={() => switchSource(s.id)}
          title={!s.available ? `${s.label} not mounted` : undefined}
          className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs transition-colors ${
            activeId === s.id
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
          }`}
        >
          {s.label}
          {!s.available && (
            <span className="text-destructive text-[10px] leading-none">!</span>
          )}
        </button>
      ))}
    </div>
  );
}
