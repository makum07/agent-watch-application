import { asc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { artifacts } from '@/lib/db/schema/sessions';

/** Every file a session's agents wrote, read or ran, oldest first. */
export function listSessionArtifacts(sessionId: string) {
  return getDb()
    .select({
      id: artifacts.id,
      file_path: artifacts.filePath,
      tool_name: artifacts.toolName,
      type: artifacts.type,
      timestamp: artifacts.timestamp,
      content_size: artifacts.contentSize,
      agent_id: artifacts.agentId,
      content_preview: artifacts.contentPreview,
    })
    .from(artifacts)
    .where(eq(artifacts.sessionId, sessionId))
    .orderBy(sql`${artifacts.timestamp} asc nulls first`, asc(artifacts.id));
}
