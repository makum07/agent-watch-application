import path from 'path';
import fs from 'fs';
import { parseJsonlFile, resolveToolCalls } from '@/lib/parser/jsonl-parser';
import type { ToolTimelineEntry } from '@/types/analytics';
import {
  getAgentFileInfo,
  getSessionFilePath,
} from '@/lib/services/session-ingester';

export function summarizeInput(input: Record<string, unknown>): string {
  if (input.file_path) return `file_path: ${String(input.file_path)}`;
  if (input.command) return String(input.command).slice(0, 120);
  if (input.pattern) return `pattern: ${String(input.pattern)}`;
  if (input.query) return `query: ${String(input.query).slice(0, 120)}`;
  if (input.url) return `url: ${String(input.url)}`;
  if (input.prompt) return String(input.prompt).slice(0, 120);
  if (input.skill) return `skill: ${String(input.skill)}`;
  if (input.old_string != null)
    return `file_path: ${String(input.file_path || '?')}`;
  const s = JSON.stringify(input);
  return s.length > 120 ? s.slice(0, 117) + '...' : s;
}

export function previewResult(result: unknown, isError: boolean): string {
  const maxLen = isError ? 300 : 200;
  if (result == null) return '';
  const s = typeof result === 'string' ? result : JSON.stringify(result);
  return s.length > maxLen ? s.slice(0, maxLen - 3) + '...' : s;
}

export type ToolTimelineResult =
  | { found: true; timeline: ToolTimelineEntry[] }
  | { found: false; error: 'Agent not found' | 'Session not found' };

/**
 * Every tool call one agent made, in order, with short input and result
 * previews. An agent whose session is not `userId`'s is not found.
 */
export async function buildToolTimeline(
  userId: string,
  sessionId: string,
  agentId: string,
): Promise<ToolTimelineResult> {
  const agent = await getAgentFileInfo(userId, agentId);

  if (!agent || agent.sessionId !== sessionId) {
    return { found: false, error: 'Agent not found' };
  }

  let convPath: string;
  if (agent.jsonlPath && fs.existsSync(agent.jsonlPath)) {
    convPath = agent.jsonlPath;
  } else {
    const filePath = await getSessionFilePath(userId, sessionId);
    if (!filePath) {
      return { found: false, error: 'Session not found' };
    }
    const projectDir = path.dirname(filePath);
    convPath = path.join(projectDir, `${agent.conversationId}.jsonl`);
  }

  if (!fs.existsSync(convPath)) {
    return { found: true, timeline: [] };
  }

  const parsed = parseJsonlFile(convPath);
  const resolved = resolveToolCalls(parsed.messages);

  const timeline: ToolTimelineEntry[] = resolved.map((tc, i) => ({
    id: tc.id,
    index: i,
    name: tc.name,
    inputSummary: summarizeInput(tc.input),
    resultPreview: previewResult(tc.result, tc.isError),
    isError: tc.isError,
    durationMs: tc.durationMs,
    isAgentSpawn: tc.isAgentSpawn,
    childAgentId: tc.childAgentId,
  }));

  return { found: true, timeline };
}
