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
import { createTestUser } from '@/testing/users';
import {
  discoverSessions,
  forceReindex,
  getAgentFileInfo,
  getAgentMessages,
  getSessionFilePath,
  ingestSession,
  visibleDiscoveredSessions,
} from './session-ingester';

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

let me: string;
beforeEach(async () => {
  me = await createTestUser();
  await resetSessions();
  await getDb().delete(skills);
  writeSession(transcript);
  vi.mocked(correlateAgents).mockClear();
});

describe('ingestSession', () => {
  it('indexes a session from its transcript', async () => {
    const session = await ingestSession(me, SESSION_ID);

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
    expect(conversation.userId).toBe(me);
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
      ingestSession(me, SESSION_ID),
      ingestSession(me, SESSION_ID),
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
    await ingestSession(me, SESSION_ID);

    const results = await Promise.all([
      forceReindex(me, SESSION_ID),
      forceReindex(me, SESSION_ID),
      ingestSession(me, SESSION_ID),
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
    expect(await ingestSession(me, 'missing')).toBeNull();
  });
});

describe('a session another user indexed', () => {
  it('is not found, re-indexed or taken over by a second user', async () => {
    const first = await ingestSession(me, SESSION_ID);
    const other = await createTestUser();

    expect(await ingestSession(other, SESSION_ID)).toBeNull();
    expect(await forceReindex(other, SESSION_ID)).toBeNull();
    expect(await getSessionFilePath(other, SESSION_ID)).toBeNull();
    const agentId = first!.agents[0].id;
    expect(await getAgentFileInfo(other, agentId)).toBeNull();
    expect(await getAgentMessages(other, SESSION_ID, agentId)).toBeNull();

    const [row] = await getDb().select().from(conversations);
    expect(row.userId).toBe(me);
    expect(correlateAgents).toHaveBeenCalledTimes(1);
    expect(await ingestSession(me, SESSION_ID)).toMatchObject({
      totalAgents: 1,
    });
    expect(await getAgentFileInfo(me, agentId)).toMatchObject({
      sessionId: SESSION_ID,
    });
  });

  it('is left out of the sessions found on disk for the second user', async () => {
    await ingestSession(me, SESSION_ID);
    const other = await createTestUser();
    const onDisk = discoverSessions();

    expect(onDisk.map((s) => s.id)).toEqual([SESSION_ID]);
    expect(
      (await visibleDiscoveredSessions(me, onDisk)).map((s) => s.id),
    ).toEqual([SESSION_ID]);
    expect(await visibleDiscoveredSessions(other, onDisk)).toEqual([]);
  });

  it('is not found for anyone while it has no owner', async () => {
    await ingestSession(me, SESSION_ID);
    await getDb().update(conversations).set({ userId: null });

    expect(await ingestSession(me, SESSION_ID)).toBeNull();
    expect(await visibleDiscoveredSessions(me, discoverSessions())).toEqual([]);
  });
});
