import { asc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { artifacts, conversations } from '@/lib/db/schema/sessions';

/** The files one agent wrote, read or ran, oldest first; empty unless its session is `userId`'s. */
export function listAgentArtifacts(userId: string, agentId: string) {
  return getDb()
    .select({
      id: artifacts.id,
      file_path: artifacts.filePath,
      tool_name: artifacts.toolName,
      type: artifacts.type,
      timestamp: artifacts.timestamp,
      content_size: artifacts.contentSize,
    })
    .from(artifacts)
    .innerJoin(conversations, sessionOwnedBy(userId, artifacts.sessionId))
    .where(eq(artifacts.agentId, agentId))
    .orderBy(sql`${artifacts.timestamp} asc nulls first`, asc(artifacts.id));
}
