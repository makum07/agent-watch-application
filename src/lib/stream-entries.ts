// Turns the `claude` CLI's stream-json events into StreamEntry log rows.
//
// Every feature that drives the CLI (execution analysis, skill analysis and
// self-healing, the improvement loop) shows the same log: `assistant`
// text/thinking/tool_use blocks and `user` tool_result blocks. The server
// uses this to record a cycle's log; the browser uses it to render the same
// log live from WebSocket events. Pure: no Node or browser APIs.

import type { StreamEntry } from '@/types/feedback';

export type StreamEntryDraft = Omit<StreamEntry, 'id' | 'timestamp'>;

/** Translates one raw stream-json event into the StreamEntry rows it produces. */
export function translateStreamEvent(
  event: Record<string, unknown>,
): StreamEntryDraft[] {
  const entries: StreamEntryDraft[] = [];
  const eventType = event.type as string;

  if (eventType === 'assistant') {
    const msg = event.message as
      | {
          content?: Array<{
            type: string;
            text?: string;
            thinking?: string;
            id?: string;
            name?: string;
            input?: Record<string, unknown>;
          }>;
        }
      | undefined;
    for (const block of msg?.content ?? []) {
      if (block.type === 'text' && block.text) {
        entries.push({ kind: 'text', text: block.text });
      }
      if (block.type === 'thinking' && block.thinking) {
        entries.push({ kind: 'thinking', text: block.thinking });
      }
      if (block.type === 'tool_use') {
        entries.push({
          kind: 'tool_use',
          toolName: block.name,
          toolInput: block.input,
          toolUseId: block.id,
        });
      }
    }
  }

  if (eventType === 'user') {
    const userMsg = event.message as
      | {
          content?: Array<{
            type: string;
            tool_use_id?: string;
            content?: string;
            is_error?: boolean;
          }>;
        }
      | undefined;
    for (const block of userMsg?.content ?? []) {
      if (block.type === 'tool_result') {
        entries.push({
          kind: 'tool_result',
          toolUseId: block.tool_use_id,
          content:
            typeof block.content === 'string'
              ? block.content
              : JSON.stringify(block.content),
          isError: block.is_error ?? false,
        });
      }
    }
  }

  // The CLI's own init event reports the model it actually resolved to run
  // with, and this new session's own id — surfacing both confirms the model
  // picker's choice actually took effect, and gives the user a session id
  // they can `claude --resume` into later for skill analysis/execution
  // analysis, which (unlike the improvement loop) always start a fresh
  // one-shot session rather than resuming an existing one.
  if (eventType === 'system' && event.subtype === 'init') {
    const model = typeof event.model === 'string' ? event.model : undefined;
    const sessionId =
      typeof event.session_id === 'string' ? event.session_id : undefined;
    entries.push({
      kind: 'system',
      text: `Session initialized (model: ${model ?? 'unknown'}${sessionId ? `, session: ${sessionId}` : ''})`,
    });
  }

  return entries;
}

/** Pulls the actual resolved model off a raw stream-json event, if this is the CLI's init event. */
export function extractResolvedModel(
  event: Record<string, unknown>,
): string | null {
  if (
    event.type === 'system' &&
    event.subtype === 'init' &&
    typeof event.model === 'string'
  ) {
    return event.model;
  }
  return null;
}

/** Pulls the new CLI session's own id off a raw stream-json event, if this is the CLI's init event. */
export function extractCliSessionId(
  event: Record<string, unknown>,
): string | null {
  if (
    event.type === 'system' &&
    event.subtype === 'init' &&
    typeof event.session_id === 'string'
  ) {
    return event.session_id;
  }
  return null;
}

/** Owns the `${prefix}-N` id counter and timestamp stamping for a cycle's stream log. */
export function createStreamLogger(prefix: string) {
  const entries: StreamEntry[] = [];
  let counter = 0;
  const push = (entry: StreamEntryDraft): StreamEntry => {
    const full: StreamEntry = {
      id: `${prefix}-${++counter}`,
      timestamp: Date.now(),
      ...entry,
    };
    entries.push(full);
    return full;
  };
  return { entries, push };
}

/**
 * Extracts and parses the ` ```json ... ``` ` fence every analysis prompt
 * asks Claude to end its response with. Returns the raw parsed object (or
 * null if there's no fence or it doesn't parse) — callers read their own
 * expected fields off it, so no per-feature response shape is baked in here.
 */
export function extractJsonFence(text: string): Record<string, unknown> | null {
  const match = text.match(/```json\s*([\s\S]*?)```/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}
