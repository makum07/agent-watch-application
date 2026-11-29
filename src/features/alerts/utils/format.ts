// Shared by the alerts page and the Teams notification the threshold monitor sends.

export function fmtCost(n: number) {
  return `$${n.toFixed(2)}`;
}

export function fmtTokens(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

export function fmtDuration(ms: number) {
  if (ms >= 3_600_000) return `${Math.round(ms / 3_600_000)}h`;
  if (ms >= 60_000) return `${Math.round(ms / 60_000)}m`;
  return `${Math.round(ms / 1000)}s`;
}

/** Session titles can carry Claude Code's XML-style tags; show plain text. */
export function stripTags(str: string) {
  return (str || '')
    .replace(/<[^>]*>/g, '')
    .replace(/<[^>]*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
