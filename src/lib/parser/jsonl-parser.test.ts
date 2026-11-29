import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  decodeProjectPath,
  getProjectDisplayName,
  parseJsonlFile,
  relativeToHome,
  resolveToolCalls,
} from './jsonl-parser';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-parser-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function writeConversation(lines: unknown[]): string {
  const file = path.join(dir, `${Math.random().toString(36).slice(2)}.jsonl`);
  fs.writeFileSync(
    file,
    lines
      .map((l) => (typeof l === 'string' ? l : JSON.stringify(l)))
      .join('\n'),
  );
  return file;
}

const conversation = [
  {
    type: 'user',
    uuid: 'u1',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: { content: 'Write the report' },
  },
  {
    type: 'assistant',
    uuid: 'a1',
    timestamp: '2026-01-01T00:00:01.000Z',
    message: {
      model: 'claude-sonnet-5',
      stop_reason: 'tool_use',
      usage: {
        input_tokens: 10,
        output_tokens: 20,
        cache_creation_input_tokens: 30,
        cache_read_input_tokens: 40,
      },
      content: [
        { type: 'thinking', thinking: 'internal' },
        {
          type: 'tool_use',
          id: 't1',
          name: 'Agent',
          input: { prompt: 'research' },
        },
      ],
    },
  },
  '{ this line is not json',
  {
    type: 'user',
    uuid: 'u2',
    timestamp: '2026-01-01T00:00:04.000Z',
    message: {
      content: [
        {
          type: 'tool_result',
          tool_use_id: 't1',
          content: 'done',
          is_error: false,
        },
      ],
    },
  },
  { type: 'summary', summary: 'ignored line type' },
];

describe('parseJsonlFile', () => {
  it('returns an empty conversation for a missing file', () => {
    expect(parseJsonlFile(path.join(dir, 'missing.jsonl')).messages).toEqual(
      [],
    );
  });

  it('keeps user and assistant lines, skipping malformed and other types', () => {
    const { messages, firstTimestamp, lastTimestamp } = parseJsonlFile(
      writeConversation(conversation),
    );
    expect(messages.map((m) => [m.id, m.role])).toEqual([
      ['u1', 'user'],
      ['a1', 'assistant'],
      ['u2', 'tool'],
    ]);
    expect(firstTimestamp).toBe('2026-01-01T00:00:00.000Z');
    expect(lastTimestamp).toBe('2026-01-01T00:00:04.000Z');
  });

  it('drops thinking blocks and maps token usage', () => {
    const assistant = parseJsonlFile(writeConversation(conversation))
      .messages[1];
    expect(assistant.content).toEqual([
      {
        type: 'tool_use',
        id: 't1',
        name: 'Agent',
        input: { prompt: 'research' },
      },
    ]);
    expect(assistant.tokenUsage).toEqual({
      input: 10,
      output: 20,
      cacheCreation: 30,
      cacheRead: 40,
    });
    expect(assistant.model).toBe('claude-sonnet-5');
  });

  it('records invoked skills from attachments and skill base-directory messages', () => {
    const { invokedSkills } = parseJsonlFile(
      writeConversation([
        {
          type: 'attachment',
          timestamp: 't0',
          attachment: {
            type: 'invoked_skills',
            skills: [{ name: 'tdd', path: '/s/tdd' }],
          },
        },
        {
          type: 'user',
          timestamp: 't1',
          message: {
            content: 'Base directory for this skill: C:\\skills\\code-review',
          },
        },
      ]),
    );
    expect(invokedSkills).toEqual([
      { name: 'tdd', path: '/s/tdd', timestamp: 't0' },
      { name: 'code-review', path: 'C:\\skills\\code-review', timestamp: 't1' },
    ]);
  });
});

describe('resolveToolCalls', () => {
  it('pairs each tool_use with its result and flags agent spawns', () => {
    const [call] = resolveToolCalls(
      parseJsonlFile(writeConversation(conversation)).messages,
    );
    expect(call).toMatchObject({
      id: 't1',
      name: 'Agent',
      isAgentSpawn: true,
      isError: false,
      durationMs: 3000,
    });
  });
});

describe('project path helpers', () => {
  it('decodes Windows and Unix dash-encoded project folders', () => {
    expect(decodeProjectPath('C--Users-bob-app')).toBe('C:\\Users\\bob\\app');
    expect(decodeProjectPath('-home-bob-app')).toBe('/home/bob/app');
  });

  it('strips the user home from display names', () => {
    expect(getProjectDisplayName('C--Users-bob-app')).toBe('app');
    expect(getProjectDisplayName('-home-bob-app')).toBe('app');
    expect(getProjectDisplayName('-mnt-c-Users-bob-app')).toBe('app');
  });

  it('makes absolute paths relative to the home folder', () => {
    expect(relativeToHome('C:\\Users\\bob\\Foo\\Bar')).toBe('Foo/Bar');
    expect(relativeToHome('/home/bob/Foo')).toBe('Foo');
    expect(relativeToHome('/opt/thing')).toBe('/opt/thing');
  });
});
