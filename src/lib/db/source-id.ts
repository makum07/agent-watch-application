import { resolveSource } from '@/lib/sources';

/**
 * The `source_id` rows of a data source are stored under. A missing or
 * unknown id means the default source, as it did when each source had its
 * own SQLite file. The default source is `default` unless
 * AGENTWATCH_SOURCES is set, so never hard-code it.
 */
export function sourceIdFor(sourceId?: string | null): string {
  return resolveSource(sourceId).id;
}
