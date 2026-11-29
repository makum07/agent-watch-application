'use client';

import { RefreshCw, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export function StatusBadge({ status }: { status: string }) {
  const config: Record<
    string,
    { bg: string; text: string; icon?: React.ReactNode }
  > = {
    completed: {
      bg: 'bg-green-400/10',
      text: 'text-green-400',
      icon: <CheckCircle className="h-2.5 w-2.5" />,
    },
    failed: {
      bg: 'bg-red-400/10',
      text: 'text-red-400',
      icon: <XCircle className="h-2.5 w-2.5" />,
    },
    analyzing: {
      bg: 'bg-yellow-400/10',
      text: 'text-yellow-400',
      icon: <RefreshCw className="h-2.5 w-2.5 animate-spin" />,
    },
    running: {
      bg: 'bg-yellow-400/10',
      text: 'text-yellow-400',
      icon: <RefreshCw className="h-2.5 w-2.5 animate-spin" />,
    },
    awaiting_review: {
      bg: 'bg-blue-400/10',
      text: 'text-blue-400',
      icon: <AlertCircle className="h-2.5 w-2.5" />,
    },
    applying: {
      bg: 'bg-purple-400/10',
      text: 'text-purple-400',
      icon: <RefreshCw className="h-2.5 w-2.5 animate-spin" />,
    },
    pending: { bg: 'bg-gray-400/10', text: 'text-gray-400' },
  };
  const c = config[status] ?? config.pending!;
  return (
    <span
      className={cn(
        'text-[10px] px-1.5 py-0.5 rounded-full inline-flex items-center gap-1',
        c.bg,
        c.text,
      )}
    >
      {c.icon}
      {status}
    </span>
  );
}
