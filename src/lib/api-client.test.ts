import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api-client';

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('builds query strings, repeating array params and skipping empty ones', async () => {
    const fetchMock = respond(200, { ok: true });
    await api.get('/api/v2/x', {
      params: { q: 'a b', roles: ['user', 'tool'], page: 0, source: undefined },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/x?q=a+b&roles=user&roles=tool&page=0',
      expect.anything(),
    );
  });

  it('sends JSON bodies', async () => {
    const fetchMock = respond(200, {});
    await api.post('/api/v2/x', { label: 'WSL' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/x',
      expect.objectContaining({
        method: 'POST',
        body: '{"label":"WSL"}',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  it('sends FormData as-is with params on the URL', async () => {
    const fetchMock = respond(201, {});
    const form = new FormData();
    form.append('file', new Blob(['hi']), 'notes.md');
    await api.post('/api/v2/x', form, { params: { source: 'wsl' } });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/x?source=wsl',
      expect.objectContaining({ body: form, headers: undefined }),
    );
  });

  it("throws an ApiError with the route's error message and status", async () => {
    respond(400, { error: 'This source is not removable' });
    const error = await api.delete('/api/v2/sources/default').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: 'This source is not removable',
      status: 400,
    });
  });

  it('falls back to the HTTP status when the body has no error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('oops', { status: 502 })),
    );
    await expect(api.get('/api/v2/x')).rejects.toThrow('HTTP 502');
  });
});
