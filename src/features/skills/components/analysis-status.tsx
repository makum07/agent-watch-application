'use client';

import { Check, X, AlertTriangle, Clock, Loader2 } from 'lucide-react';

export const STATUS_CONFIG: Record<
  string,
  { color: string; icon: React.ReactNode; label: string }
> = {
  pending: {
    color: 'var(--aw-text-2)',
    icon: <Clock className="h-3 w-3" />,
    label: 'Pending',
  },
  analyzing: {
    color: 'var(--aw-purple-light)',
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
    label: 'Analyzing',
  },
  awaiting_review: {
    color: 'var(--aw-orange-bright)',
    icon: <AlertTriangle className="h-3 w-3" />,
    label: 'Awaiting Review',
  },
  applying: {
    color: 'var(--aw-blue)',
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
    label: 'Applying',
  },
  completed: {
    color: 'var(--aw-green)',
    icon: <Check className="h-3 w-3" />,
    label: 'Completed',
  },
  failed: {
    color: 'var(--aw-red-bright)',
    icon: <X className="h-3 w-3" />,
    label: 'Failed',
  },
  cancelled: {
    color: 'var(--aw-text-3)',
    icon: <X className="h-3 w-3" />,
    label: 'Cancelled',
  },
};
