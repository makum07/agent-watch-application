import { and, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { agents, conversations } from '@/lib/db/schema/sessions';
import { agentIndexOrder } from '@/lib/services/session-ingester';
import { parseJsonlFile } from '@/lib/parser/jsonl-parser';
import type { SearchResult } from '@/types/session';
import type { ParsedMessage } from '@/lib/parser/jsonl-parser';
import type { ContentBlock } from '@/types/session';

export function extractTextFromMessage(msg: ParsedMessage): string {
  const parts: string[] = [];
  for (const block of msg.content) {
    const b = block as ContentBlock;
    if (b.type === 'text') {
      parts.push(b.text);
    } else if (b.type === 'tool_use') {
      parts.push(b.name);
      const inp = b.input;
      if (inp && typeof inp === 'object') {
        // Include command, description, prompt fields from tool inputs
        for (const key of [
          'command',
          'description',
          'prompt',
          'path',
          'file_path',
        ]) {
          const val = (inp as Record<string, unknown>)[key];
          if (typeof val === 'string' && val.length < 500) parts.push(val);
        }
      }
    }
  }
  return parts.join(' ');
}

export function buildSnippet(
  text: string,
  query: string,
  windowSize = 220,
): { snippet: string; matchOffset: number } {
  const lower = text.toLowerCase();
  const qLower = query.toLowerCase();
  const idx = lower.indexOf(qLower);
  if (idx === -1)
    return { snippet: text.slice(0, windowSize), matchOffset: -1 };

  const prefixLen = 80;
  const start = Math.max(0, idx - prefixLen);
  const end = Math.min(text.length, start + windowSize);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  const snippet = prefix + text.slice(start, end) + suffix;
  const matchOffset = idx - start + prefix.length;

  return { snippet, matchOffset };
}

export interface SessionSearchOptions {
  q: string;
  agentTypes: string[];
  roles: string[];
  page: number;
  limit: number;
}

/**
 * Finds messages in every agent of a session that contain the query, oldest
 * first; nothing unless the session is `userId`'s.
 */
export async function searchSessionMessages(
  userId: string,
  id: string,
  { q, agentTypes, roles, page, limit }: SessionSearchOptions,
) {
  const agentRows = await getDb()
    .select({
      id: agents.id,
      type: agents.type,
      subagent_type: agents.subagentType,
      description: agents.description,
      jsonl_path: agents.jsonlPath,
    })
    .from(agents)
    .innerJoin(conversations, sessionOwnedBy(userId, agents.sessionId))
    .where(
      and(
        eq(agents.sessionId, id),
        agentTypes.length > 0
          ? or(
              inArray(agents.type, agentTypes),
              inArray(agents.subagentType, agentTypes),
            )
          : undefined,
      ),
    )
    .orderBy(...agentIndexOrder);

  const results: SearchResult[] = [];
  const qLower = q.toLowerCase();

  for (const row of agentRows) {
    if (!row.jsonl_path) continue;

    const parsed = parseJsonlFile(row.jsonl_path);

    for (const msg of parsed.messages) {
      if (roles.length > 0 && !roles.includes(msg.role)) continue;

      const text = extractTextFromMessage(msg);
      if (!text.toLowerCase().includes(qLower)) continue;

      const { snippet, matchOffset } = buildSnippet(text, q);
      const agentName = row.description || row.subagent_type || row.type;

      results.push({
        agentId: row.id,
        agentName,
        agentType: row.type,
        agentSubtype: row.subagent_type,
        messageId: msg.id,
        messageIndex: msg.index,
        role: msg.role,
        timestamp: msg.timestamp,
        snippet,
        matchOffset,
      });
    }
  }

  results.sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );

  const total = results.length;
  const paginated = results.slice(page * limit, (page + 1) * limit);

  return { results: paginated, total, hasMore: (page + 1) * limit < total };
}
