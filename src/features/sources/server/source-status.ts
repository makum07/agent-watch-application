import fs from 'fs';
import { isRemovableSource, type SourceConfig } from '@/lib/sources';
import type { SourceStatus } from '../types/source-status';

export function toSourceStatuses(sources: SourceConfig[]): SourceStatus[] {
  return sources.map((s) => ({
    id: s.id,
    label: s.label,
    path: s.path,
    available: fs.existsSync(s.path),
    removable: isRemovableSource(s.id),
  }));
}
