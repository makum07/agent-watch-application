import { describe, expect, it } from 'vitest';
import {
  createStreamLogger,
  extractCliSessionId,
  extractJsonFence,
  extractResolvedModel,
  translateStreamEvent,
} from './stream-entries';

describe('translateStreamEvent', () => {
  it('turns assistant text, thinking and tool calls into log rows', () => {
    expect(
      translateStreamEvent({
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'Looking at the session' },
            { type: 'thinking', thinking: 'check the orchestrator first' },
            {
              type: 'tool_use',
              id: 't1',
              name: 'Read',
              input: { file_path: '/a.md' },
            },
          ],
        },
      }),
    ).toEqual([
      { kind: 'text', text: 'Looking at the session' },
      { kind: 'thinking', text: 'check the orchestrator first' },
      {
        kind: 'tool_use',
        toolName: 'Read',
        toolInput: { file_path: '/a.md' },
        toolUseId: 't1',
      },
    ]);
  });

  it('turns tool results into rows, serialising non-text content', () => {
    expect(
      translateStreamEvent({
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 't1',
              content: [{ type: 'text', text: 'x' }],
              is_error: true,
            },
          ],
        },
      }),
    ).toEqual([
      {
        kind: 'tool_result',
        toolUseId: 't1',
        content: '[{"type":"text","text":"x"}]',
        isError: true,
      },
    ]);
  });

  it('reports the model and session id from the init event', () => {
    const init = {
      type: 'system',
      subtype: 'init',
      model: 'claude-sonnet-5',
      session_id: 'cli-1',
    };
    expect(translateStreamEvent(init)).toEqual([
      {
        kind: 'system',
        text: 'Session initialized (model: claude-sonnet-5, session: cli-1)',
      },
    ]);
    expect(extractResolvedModel(init)).toBe('claude-sonnet-5');
    expect(extractCliSessionId(init)).toBe('cli-1');
    expect(extractResolvedModel({ type: 'assistant' })).toBeNull();
  });
});

describe('stream helpers', () => {
  it('numbers logged rows with a prefix', () => {
    const logger = createStreamLogger('ea');
    logger.push({ kind: 'text', text: 'a' });
    logger.push({ kind: 'text', text: 'b' });
    expect(logger.entries.map((e) => e.id)).toEqual(['ea-1', 'ea-2']);
  });

  it('parses the json fence a response ends with', () => {
    expect(extractJsonFence('Done.\n```json\n{"ok": true}\n```')).toEqual({
      ok: true,
    });
    expect(extractJsonFence('no fence')).toBeNull();
    expect(extractJsonFence('```json\n{broken\n```')).toBeNull();
  });
});
