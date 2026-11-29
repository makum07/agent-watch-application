// Pure helpers for the execution timeline: tick spacing, time labels, pane lookup.

export function tickInterval(zoom: number): number {
  const pxPerSec = zoom * 1000;
  if (pxPerSec < 0.3) return 30 * 60 * 1000;
  if (pxPerSec < 1.5) return 10 * 60 * 1000;
  if (pxPerSec < 5) return 5 * 60 * 1000;
  if (pxPerSec < 15) return 1 * 60 * 1000;
  if (pxPerSec < 60) return 30 * 1000;
  if (pxPerSec < 150) return 10 * 1000;
  return 1000;
}

export function formatTimeLabel(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h${m > 0 ? `${m}m` : ''}`;
  if (m > 0) return `${m}m${sec > 0 ? `${sec}s` : ''}`;
  return `${sec}s`;
}

export function fileName(filePath: string): string {
  return filePath.replace(/\\/g, '/').split('/').pop() || filePath;
}
