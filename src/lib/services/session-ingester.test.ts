import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db/client';
import {
  agents,
  conversations,
  messageSearch,
  timelineEvents,
} from '@/lib/db/schema/sessions';
import { skillExecutions, skills } from '@/lib/db/schema/skills';
import { correlateAgents } from '@/lib/parser/agent-correlator';
import { resetSessions } from '@/testing/session-fixtures';
import { forceReindex, ingestSession } from './session-ingester';

// Wrapped so a test can count how often a session is actually indexed.
vi.mock('@/lib/parser/agent-correlator', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/lib/parser/agent-correlator')>();
  return { ...original, correlateAgents: vi.fn(original.correlateAgents) };
});

const SESSION_ID = '11111111-2222-3333-4444-555555555555';

/** Writes a session transcript into the test data source's projects folder. */
function writeSession(lines: unknown[]) {
  const dir = path.join(process.env.CLAUDE_HOME!, 'projects', 'C--work-shop');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${SESSION_ID}.jsonl`),
    lines.map((l) => JSON.stringify(l)).join('\n'),
  );
}

const transcript = [
  {
    type: 'user',
    uuid: 'u1',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: { role: 'user', content: 'Review the billing\u0000 module' },
  },
  {
    type: 'assistant',
    uuid: 'a1',
    timestamp: '2026-01-01T00:00:01.000Z',
    message: {
      role: 'assistant',
      model: 'claude-sonnet-5',
      content: [
        {
          type: 'tool_use',
          id: 'skill-1',
          name: 'Skill',
          input: { skill: 'Code_Review', args: 'billing\u0000' },
        },
      ],
    },
  },
  {
    type: 'user',
    uuid: 'u2',
    timestamp: '2026-01-01T00:00:03.000Z',
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'skill-1', content: 'done' },
      ],
    },
  },
  {
    type: 'assistant',
    uuid: 'a2',
    timestamp: '2026-01-01T00:00:04.000Z',
    message: {
      role: 'assistant',
      model: 'claude-sonnet-5',
      content: [{ type: 'text', text: 'All good\u0000 here.' }],
    },
  },
];

async function rowCounts() {
  const db = getDb();
  const count = async (rows: Promise<unknown[]>) => (await rows).length;
  return {
    conversations: await count(db.select().from(conversations)),
    agents: await count(db.select().from(agents)),
    timeline: await count(db.select().from(timelineEvents)),
    messages: await count(db.select().from(messageSearch)),
    executions: await count(db.select().from(skillExecutions)),
  };
}

beforeEach(async () => {
  await resetSessions();
  await getDb().delete(skills);
  writeSession(transcript);
  vi.mocked(correlateAgents).mockClear();
});

describe('ingestSession', () => {
  it('indexes a session from its transcript', async () => {
    const session = await ingestSession(SESSION_ID);

    expect(session).toMatchObject({
      id: SESSION_ID,
      totalAgents: 1,
      primaryModel: 'claude-sonnet-5',
    });
    expect(session?.agents[0]).toMatchObject({
      type: 'orchestrator',
      response: 'All good here.',
      toolCalls: [{ name: 'Skill', count: 1 }],
      skillInvocations: [
        expect.objectContaining({ skill: 'Code_Review', args: 'billing' }),
      ],
    });
    expect(await rowCounts()).toEqual({
      conversations: 1,
      agents: 1,
      timeline: 2,
      messages: 2,
      executions: 1,
    });

    const [conversation] = await getDb().select().from(conversations);
    expect(conversation.sourceId).toBe('default');
    const texts = await getDb()
      .select({ text: messageSearch.text })
      .from(messageSearch)
      .where(eq(messageSearch.sessionId, SESSION_ID));
    expect(texts.map((t) => t.text).sort()).toEqual([
      'All good here.',
      'Review the billing module',
    ]);
    const [skill] = await getDb().select().from(skills);
    expect(skill).toMatchObject({ name: 'code-review', sourceId: 'default' });
  });

  it('indexes the same session once when asked twice at the same time', async () => {
    const [a, b] = await Promise.all([
      ingestSession(SESSION_ID),
      ingestSession(SESSION_ID),
    ]);

    expect(a?.totalAgents).toBe(1);
    expect(b?.totalAgents).toBe(1);
    expect(correlateAgents).toHaveBeenCalledTimes(1);
    expect(await rowCounts()).toMatchObject({
      agents: 1,
      timeline: 2,
      messages: 2,
      executions: 1,
    });
  });

  it('re-indexes without duplicates while another index of the session runs', async () => {
    await ingestSession(SESSION_ID);

    const results = await Promise.all([
      forceReindex(SESSION_ID),
      forceReindex(SESSION_ID),
      ingestSession(SESSION_ID),
    ]);

    expect(results.map((s) => s?.totalAgents)).toEqual([1, 1, 1]);
    expect(await rowCounts()).toMatchObject({
      conversations: 1,
      agents: 1,
      timeline: 2,
      messages: 2,
      executions: 1,
    });
  });

  it('returns null for a session in no data source', async () => {
    expect(await ingestSession('missing')).toBeNull();
  });
});
