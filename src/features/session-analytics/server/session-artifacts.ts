import { asc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { artifacts, conversations } from '@/lib/db/schema/sessions';

/** Every file a session's agents wrote, read or ran, oldest first; empty unless the session is `userId`'s. */
export function listSessionArtifacts(userId: string, sessionId: string) {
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
    .innerJoin(conversations, sessionOwnedBy(userId, artifacts.sessionId))
    .where(eq(artifacts.sessionId, sessionId))
    .orderBy(sql`${artifacts.timestamp} asc nulls first`, asc(artifacts.id));
}
