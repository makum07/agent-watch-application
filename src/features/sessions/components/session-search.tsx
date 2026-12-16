'use client';

import { useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Search, Loader2, ArrowRight, Quote } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { formatRelativeTime } from '@/lib/utils';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useSearchSessions } from '../api/search-sessions';

const UUID_RE =
  /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

function extractId(raw: string): string | null {
  const trimmed = raw.trim();
  // Direct UUID
  if (UUID_RE.test(trimmed)) return trimmed;
  // Path ending in UUID or UUID.jsonl
  const part =
    trimmed
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.jsonl$/, '') ?? '';
  if (UUID_RE.test(part)) return part;
  return null;
}

export function SessionSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);

  const directId = extractId(query);
  const debouncedQuery = useDebouncedValue(query, 300);
  const searchEnabled = !!debouncedQuery.trim() && !extractId(debouncedQuery);
  const search = useSearchSessions({
    query: debouncedQuery,
    queryConfig: { enabled: searchEnabled, placeholderData: keepPreviousData },
  });
  // Earlier results stay up while the next search runs, and clear once the box is empty or holds an ID.
  const results = !query.trim() || directId ? [] : (search.data ?? []);
  const loading = searchEnabled && search.isFetching;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      if (directId) {
        router.push(`/session/${directId}`);
        setFocused(false);
      } else if (results.length > 0) {
        router.push(`/session/${results[0].sessionId}`);
        setFocused(false);
      }
    }
  }

  return (
    <div className="relative w-full">
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          className="h-10 pl-10 pr-10 text-sm bg-muted/50 border-border"
          placeholder="Search sessions, prompts, responses, or paste an ID…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 200)}
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
        )}
        {directId && !loading && (
          <ArrowRight className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
        )}
      </div>

      {focused && directId && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden">
          <button
            className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-accent text-left transition-colors"
            onClick={() => {
              router.push(`/session/${directId}`);
              setFocused(false);
            }}
          >
            <ArrowRight className="h-4 w-4 text-primary shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">Open session</div>
              <div className="text-xs text-muted-foreground font-mono truncate">
                {directId}
              </div>
            </div>
          </button>
        </div>
      )}

      {focused && !directId && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden max-h-[70vh] overflow-y-auto">
          {results.map((s) => (
            <button
              key={s.sessionId}
              className="w-full flex items-start gap-3 px-3 py-2.5 hover:bg-accent text-left transition-colors"
              onClick={() => {
                router.push(`/session/${s.sessionId}`);
                setFocused(false);
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <div className="text-sm font-medium truncate">{s.title}</div>
                  <div className="text-xs text-muted-foreground shrink-0 ml-auto">
                    {formatRelativeTime(s.lastOpened)}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground truncate">
                  {s.project.split(/[/\\]/).pop()}
                </div>
                {s.matchType === 'content' && s.snippet && (
                  <div className="flex items-start gap-1.5 mt-1 text-xs text-foreground/70 italic">
                    <Quote className="h-3 w-3 shrink-0 mt-0.5 text-primary/60" />
                    <span className="line-clamp-2">{s.snippet}</span>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
