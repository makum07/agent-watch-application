import { asc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { artifacts } from '@/lib/db/schema/sessions';

/** The files one agent wrote, read or ran, oldest first. */
export function listAgentArtifacts(agentId: string) {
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
    .where(eq(artifacts.agentId, agentId))
    .orderBy(sql`${artifacts.timestamp} asc nulls first`, asc(artifacts.id));
}
