import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDb } from '@/lib/db/client';
import { executionAnalysisCycles } from '@/lib/db/schema/analysis';
import {
  agents,
  artifacts,
  conversations,
  messageSearch,
  sessionHistory,
  timelineEvents,
  workspaceSnapshots,
} from '@/lib/db/schema/sessions';
import { skillExecutions } from '@/lib/db/schema/skills';
import { createTestUser } from './users';

// Helpers that put a session and its agents into the test database (see setup-test-db.ts).

let owner: Promise<string> | undefined;

/**
 * The user fixture sessions belong to unless a test passes another one
 * (ADR-0009). Created once per test file, which has its own database.
 */
export function fixtureOwner(): Promise<string> {
  owner ??= createTestUser('Fixture Owner');
  return owner;
}

/** Empties every table a session's rows live in, children before parents. */
export async function resetSessions() {
  const db = getDb();
  await db.delete(skillExecutions);
  await db.delete(executionAnalysisCycles);
  await db.delete(agents);
  await db.delete(artifacts);
  await db.delete(timelineEvents);
  await db.delete(messageSearch);
  await db.delete(conversations);
  await db.delete(workspaceSnapshots);
  await db.delete(sessionHistory);
}

export async function insertSession(
  id: string,
  filePath = path.join(os.tmpdir(), `${id}.jsonl`),
  sourceId = 'default',
  userId?: string | null,
) {
  await getDb()
    .insert(conversations)
    .values({
      id,
      userId: userId === undefined ? await fixtureOwner() : userId,
      sourceId,
      project: 'proj',
      filePath,
    });
}

export interface AgentFixture {
  id: string;
  sessionId: string;
  type?: string;
  subagentType?: string | null;
  description?: string | null;
  depth?: number;
  prompt?: string | null;
  response?: string | null;
  startTime?: number | null;
  endTime?: number | null;
  durationMs?: number | null;
  jsonlPath?: string | null;
}

export async function insertAgent(a: AgentFixture) {
  await getDb()
    .insert(agents)
    .values({
      id: a.id,
      sessionId: a.sessionId,
      conversationId: a.id,
      type: a.type ?? 'subagent',
      subagentType: a.subagentType ?? null,
      description: a.description ?? null,
      depth: a.depth ?? 1,
      prompt: a.prompt ?? null,
      response: a.response ?? null,
      startTime: a.startTime ?? null,
      endTime: a.endTime ?? null,
      durationMs: a.durationMs ?? null,
      jsonlPath: a.jsonlPath ?? null,
    });
}

/** Writes JSONL lines to a fresh temp file and returns its path. */
export function writeJsonl(lines: unknown[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-jsonl-'));
  const file = path.join(dir, 'conversation.jsonl');
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'));
  return file;
}
