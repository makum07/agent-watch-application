import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSessionFile } from './session-file-client';

function respond(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchSessionFile', () => {
  it('returns file content, or the server error message', async () => {
    respond(200, { content: 'hello' });
    expect(await fetchSessionFile('s', 'a.md')).toEqual({
      ok: true,
      content: 'hello',
    });

    respond(403, { error: 'Outside the project' });
    expect(await fetchSessionFile('s', 'a.md')).toEqual({
      ok: false,
      error: 'Outside the project',
    });

    respond(500, {});
    expect(await fetchSessionFile('s', 'a.md')).toEqual({
      ok: false,
      error: 'HTTP 500',
    });
  });
});
