import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAgentArtifacts, fetchAgentMessages, fetchContextGraph } from './agents';

function respond(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

afterEach(() => vi.unstubAllGlobals());

describe('agents api', () => {
  it('defaults missing artifacts and graph to empty values', async () => {
    respond(200, {});
    expect(await fetchAgentArtifacts('s', 'a')).toEqual([]);
    expect(await fetchContextGraph('s')).toBeNull();
  });

  it('requests a messages page and rejects on an HTTP error', async () => {
    respond(200, { messages: [], total: 0, hasMore: false, page: 2 });
    await expect(fetchAgentMessages('s1', 'a1', 2, 50)).resolves.toMatchObject({ page: 2 });
    expect(vi.mocked(fetch)).toHaveBeenCalledWith('/api/v2/sessions/s1/agent-messages?agentId=a1&page=2&limit=50');

    respond(404, {});
    await expect(fetchAgentMessages('s1', 'a1', 0, 50)).rejects.toThrow('HTTP 404');
  });
});
