import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { requestWithCookie } from '@/testing/auth';

// Every /api/v2 route needs a signed-in user (ADR-0008). This walks the
// route files, so a new route that forgets `withUser` fails here.

/** Routes open without a session, each with the check that replaces it. */
const EXEMPT: Record<string, string> = {
  // Claude Code's edit-approval hook has no cookie; loopback callers only.
  'hooks/permission/route.ts': 'isLoopbackRequest',
};

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === 'route.ts' ? [full] : [];
  });
}

const files = routeFiles(__dirname).map((file) => ({
  file,
  name: path.relative(__dirname, file).split(path.sep).join('/'),
}));

describe('/api/v2 routes', () => {
  it('are all found', () => {
    expect(files.length).toBeGreaterThan(40);
    for (const name of Object.keys(EXEMPT)) {
      expect(files.map((f) => f.name)).toContain(name);
    }
  });

  it.each(files.filter((f) => EXEMPT[f.name]))(
    '$name uses its own check instead',
    ({ file, name }) => {
      expect(fs.readFileSync(file, 'utf8')).toContain(EXEMPT[name]);
    },
  );

  it.each(files.filter((f) => !EXEMPT[f.name]))(
    '$name wraps every handler in withUser and answers 401 without a session',
    async ({ file }) => {
      const source = fs.readFileSync(file, 'utf8');
      const mod = (await import(file)) as Record<string, unknown>;
      const handlers = METHODS.filter((m) => typeof mod[m] === 'function');
      expect(handlers.length).toBeGreaterThan(0);

      for (const method of handlers) {
        expect(source).toMatch(
          new RegExp(`export const ${method} = withUser\\(`),
        );
        const handler = mod[method] as (
          req: Request,
          context: unknown,
        ) => Promise<Response>;
        const response = await handler(
          requestWithCookie('/api/v2/x', undefined, { method }),
          { params: Promise.resolve({}) },
        );
        expect(response.status, `${method} without a session`).toBe(401);
        expect(await response.json()).toEqual({ error: 'Sign in required' });
      }
    },
  );
});
