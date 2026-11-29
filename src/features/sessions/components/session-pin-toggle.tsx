'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Pin, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SessionHistory } from '@/types/history';
import {
  getSessionHistoryQueryOptions,
  useSessionHistory,
} from '../api/get-session-history';
import { useUpdateSessionFlag } from '../api/update-session-flag';

interface SessionPinToggleProps {
  sessionId: string;
}

/** Star/Pin toggle for the session detail header — mirrors the same controls on the Home session cards. */
export function SessionPinToggle({ sessionId }: SessionPinToggleProps) {
  const queryClient = useQueryClient();
  const historyKey = getSessionHistoryQueryOptions({ sessionId }).queryKey;
  const history = useSessionHistory({ sessionId });
  const isPinned = !!history.data?.isPinned;
  const isFavorite = !!history.data?.isFavorite;

  // Flip the star/pin at once and roll back if the server rejects the change.
  const updateFlag = useUpdateSessionFlag({
    mutationConfig: {
      onMutate: async ({ flag, value }) => {
        await queryClient.cancelQueries({ queryKey: historyKey });
        const previous = queryClient.getQueryData<SessionHistory | null>(
          historyKey,
        );
        queryClient.setQueryData<SessionHistory | null>(historyKey, (old) =>
          old ? { ...old, [flag]: value } : old,
        );
        return { previous };
      },
      onError: (_error, _variables, context) => {
        queryClient.setQueryData(
          historyKey,
          (context as { previous?: SessionHistory | null } | undefined)
            ?.previous,
        );
      },
    },
  });

  const toggle = (field: 'isPinned' | 'isFavorite') => {
    updateFlag.mutate({
      sessionId,
      flag: field,
      value: field === 'isPinned' ? !isPinned : !isFavorite,
    });
  };

  if (history.isPending) return null;

  return (
    <div className="flex items-center gap-0.5 shrink-0">
      <button
        onClick={() => toggle('isFavorite')}
        title={isFavorite ? 'Unfavorite' : 'Favorite'}
        className={cn(
          'p-1.5 rounded transition-colors',
          isFavorite
            ? 'text-yellow-400'
            : 'text-[var(--aw-text-2)] hover:text-yellow-400 hover:bg-[var(--aw-bg-3)]',
        )}
      >
        <Star className={cn('h-3.5 w-3.5', isFavorite && 'fill-yellow-400')} />
      </button>
      <button
        onClick={() => toggle('isPinned')}
        title={isPinned ? 'Unpin' : 'Pin'}
        className={cn(
          'p-1.5 rounded transition-colors',
          isPinned
            ? 'text-[var(--aw-blue)]'
            : 'text-[var(--aw-text-2)] hover:text-[var(--aw-blue)] hover:bg-[var(--aw-bg-3)]',
        )}
      >
        <Pin
          className={cn('h-3.5 w-3.5', isPinned && 'fill-[var(--aw-blue)]')}
        />
      </button>
    </div>
  );
}
