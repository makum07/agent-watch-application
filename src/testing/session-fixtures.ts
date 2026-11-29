import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDatabase } from '@/lib/db/database';

// Helpers that put a session and its agents into the test database (see setup-test-db.ts).

export function resetSessions() {
  const db = getDatabase();
  db.prepare('DELETE FROM agents').run();
  db.prepare('DELETE FROM conversations').run();
}

export function insertSession(
  id: string,
  filePath = path.join(os.tmpdir(), `${id}.jsonl`),
) {
  getDatabase()
    .prepare(
      'INSERT INTO conversations (id, project, file_path) VALUES (?, ?, ?)',
    )
    .run(id, 'proj', filePath);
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

export function insertAgent(a: AgentFixture) {
  getDatabase()
    .prepare(
      `INSERT INTO agents (id, session_id, conversation_id, type, subagent_type, description, depth, prompt, response, start_time, end_time, duration_ms, jsonl_path)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      a.id,
      a.sessionId,
      a.id,
      a.type ?? 'subagent',
      a.subagentType ?? null,
      a.description ?? null,
      a.depth ?? 1,
      a.prompt ?? null,
      a.response ?? null,
      a.startTime ?? null,
      a.endTime ?? null,
      a.durationMs ?? null,
      a.jsonlPath ?? null,
    );
}

/** Writes JSONL lines to a fresh temp file and returns its path. */
export function writeJsonl(lines: unknown[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-jsonl-'));
  const file = path.join(dir, 'conversation.jsonl');
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'));
  return file;
}
