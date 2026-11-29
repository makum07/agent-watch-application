// Display labels and colours shared by the analysis cycle and finding cards.

export const STATUS_META: Record<string, { label: string; color: string }> = {
  analyzing: { label: 'Analyzing…', color: 'var(--aw-blue)' },
  completed: { label: 'Completed', color: 'var(--aw-green)' },
  failed: { label: 'Failed', color: 'var(--aw-red-bright)' },
  cancelled: { label: 'Cancelled', color: 'var(--aw-text-3)' },
  pending: { label: 'Pending', color: 'var(--aw-text-3)' },
};

export function humanizeLabel(raw: string): string {
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const CONFIDENCE_COLOR: Record<string, string> = {
  high: 'var(--aw-green)',
  medium: 'var(--aw-yellow)',
  low: 'var(--aw-text-4)',
};
