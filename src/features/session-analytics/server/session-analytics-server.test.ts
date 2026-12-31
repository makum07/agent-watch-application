import { beforeEach, describe, expect, it } from 'vitest';
import {
  fixtureOwner,
  insertAgent,
  insertSession,
  resetSessions,
  writeJsonl,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import { buildSnippet, searchSessionMessages } from './session-search';
import {
  buildToolTimeline,
  previewResult,
  summarizeInput,
} from './tool-timeline';
import { assignAgentsToPhases, extractWorkflowMeta } from './workflow-parser';

const conversation = [
  {
    type: 'user',
    uuid: 'u1',
    timestamp: '2026-01-01T00:00:00.000Z',
    message: { content: 'Find the flaky billing test' },
  },
  {
    type: 'assistant',
    uuid: 'a1',
    timestamp: '2026-01-01T00:00:01.000Z',
    message: {
      content: [
        {
          type: 'tool_use',
          id: 't1',
          name: 'Bash',
          input: { command: 'npm test -- billing' },
        },
      ],
    },
  },
  {
    type: 'user',
    uuid: 'u2',
    timestamp: '2026-01-01T00:00:03.000Z',
    message: {
      content: [
        {
          type: 'tool_result',
          tool_use_id: 't1',
          content: '1 failing',
          is_error: true,
        },
      ],
    },
  },
];

beforeEach(async () => {
  await resetSessions();
  await insertSession('s1');
});

describe('session search', () => {
  it('builds a snippet around the match with ellipses', () => {
    const text = `${'x'.repeat(100)} needle ${'y'.repeat(300)}`;
    const { snippet, matchOffset } = buildSnippet(text, 'NEEDLE');
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet.slice(matchOffset, matchOffset + 6)).toBe('needle');
  });

  it('finds matching messages across agents, filtered by role', async () => {
    await insertAgent({
      id: 'tester',
      sessionId: 's1',
      description: 'Test runner',
      jsonlPath: writeJsonl(conversation),
    });

    const all = await searchSessionMessages(await fixtureOwner(), 's1', {
      q: 'billing',
      agentTypes: [],
      roles: [],
      page: 0,
      limit: 50,
    });
    expect(all.results.map((r) => [r.messageId, r.role, r.agentName])).toEqual([
      ['u1', 'user', 'Test runner'],
      ['a1', 'assistant', 'Test runner'],
    ]);

    const userOnly = await searchSessionMessages(await fixtureOwner(), 's1', {
      q: 'billing',
      agentTypes: [],
      roles: ['user'],
      page: 0,
      limit: 50,
    });
    expect(userOnly.total).toBe(1);
  });
});

describe('tool timeline', () => {
  it('summarizes inputs and truncates result previews', () => {
    expect(summarizeInput({ file_path: '/a.ts' })).toBe('file_path: /a.ts');
    expect(summarizeInput({ command: 'ls' })).toBe('ls');
    expect(previewResult('x'.repeat(500), false)).toHaveLength(200);
    expect(previewResult(null, false)).toBe('');
  });

  it('lists an agent tool calls with error flags', async () => {
    await insertAgent({
      id: 'tester',
      sessionId: 's1',
      jsonlPath: writeJsonl(conversation),
    });

    const result = await buildToolTimeline(
      await fixtureOwner(),
      's1',
      'tester',
    );

    expect(result).toMatchObject({
      found: true,
      timeline: [
        {
          name: 'Bash',
          inputSummary: 'npm test -- billing',
          isError: true,
          durationMs: 2000,
        },
      ],
    });
  });

  it('reports an agent that is not in the session', async () => {
    await insertAgent({ id: 'tester', sessionId: 's1' });
    expect(
      await buildToolTimeline(await fixtureOwner(), 'other', 'tester'),
    ).toEqual({
      found: false,
      error: 'Agent not found',
    });
  });

  it("does not find an agent of another user's session", async () => {
    await insertAgent({ id: 'tester', sessionId: 's1' });
    expect(
      await buildToolTimeline(await createTestUser(), 's1', 'tester'),
    ).toEqual({ found: false, error: 'Agent not found' });
  });
});

describe('workflow parser', () => {
  it('reads name, description and phases from a workflow script', () => {
    const script = `export const meta = { name: 'release', description: 'Ship it', phases: [{ title: 'Build' }, { title: 'Verify' }] };
      phase('Publish');`;
    expect(extractWorkflowMeta(script)).toEqual({
      name: 'release',
      description: 'Ship it',
      phaseNames: ['Build', 'Verify', 'Publish'],
    });
  });

  it('assigns an agent to the first phase its description mentions', () => {
    const phases = assignAgentsToPhases(
      [
        {
          id: 'a1',
          description: 'Verify the build',
          startTime: '2026-01-01T00:00:00Z',
        },
      ],
      ['Build', 'Verify'],
    );
    expect(phases.find((p) => p.title === 'Build')?.agentIds).toEqual(['a1']);
  });
});
