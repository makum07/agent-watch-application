import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { user } from '@/lib/db/schema/auth';
import { readLocalSettings } from '@/lib/local-settings';
import {
  cookieHeader,
  requestWithCookie,
  signUpTestUser,
} from '@/testing/auth';
import { createAuth, getAuth, isEmailDomainAllowed } from './auth';
import { requireUser, withUser } from './current-user';
import { getLocalUserId } from './local-user';
import { getUserFromHeaders } from './session';

const headersWith = (cookie: string) => new Headers({ cookie });

describe('sign-up', () => {
  it('creates a user, signs them in, and stores the email in lower case', async () => {
    const { user: created, cookie } = await signUpTestUser({
      name: 'Ada Lovelace',
      email: 'Ada@Example.com',
    });

    expect(created.email).toBe('ada@example.com');
    expect(await getUserFromHeaders(headersWith(cookie))).toEqual({
      id: created.id,
      email: 'ada@example.com',
      name: 'Ada Lovelace',
    });
    const [row] = await getDb()
      .select()
      .from(user)
      .where(eq(user.id, created.id));
    expect(row.emailVerified).toBe(false);
  });

  it('refuses an email that already has an account', async () => {
    await signUpTestUser({ email: 'grace@example.com' });
    await expect(
      signUpTestUser({ email: 'grace@example.com' }),
    ).rejects.toThrow(/already exists/i);
  });

  it('refuses a password shorter than eight characters', async () => {
    await expect(signUpTestUser({ password: 'short' })).rejects.toThrow(
      /password too short/i,
    );
  });
});

describe('sign-in and sign-out', () => {
  it('signs in with the right password and out again', async () => {
    const { user: created, password } = await signUpTestUser();
    const { headers } = await getAuth().api.signInEmail({
      body: { email: created.email, password },
      returnHeaders: true,
    });
    const cookie = cookieHeader(headers.getSetCookie());
    expect((await getUserFromHeaders(headersWith(cookie)))?.id).toBe(
      created.id,
    );

    await getAuth().api.signOut({ headers: headersWith(cookie) });
    expect(await getUserFromHeaders(headersWith(cookie))).toBeNull();
  });

  it('refuses a wrong password', async () => {
    const { user: created } = await signUpTestUser();
    await expect(
      getAuth().api.signInEmail({
        body: { email: created.email, password: 'not-the-password' },
      }),
    ).rejects.toThrow(/invalid email or password/i);
  });

  it('has no user without a cookie or with a made-up one', async () => {
    expect(await getUserFromHeaders(new Headers())).toBeNull();
    expect(
      await getUserFromHeaders(
        headersWith('agentwatch.session_token=made-up.value'),
      ),
    ).toBeNull();
  });

  it("records each signed-in user as this machine's user", async () => {
    const first = await signUpTestUser();
    expect(getLocalUserId()).toBe(first.user.id);

    const second = await signUpTestUser();
    await getAuth().api.signInEmail({
      body: { email: first.user.email, password: first.password },
    });
    expect(readLocalSettings().localUserId).toBe(first.user.id);
    expect(second.user.id).not.toBe(first.user.id);
  });
});

describe('email domain allowlist', () => {
  const auth = createAuth({
    secret: 'test-secret-that-is-at-least-32-characters',
    baseURL: 'http://localhost:3456',
    allowedEmailDomains: ['eg.dk', 'eg.no'],
  });

  it('lets in addresses at an allowed domain, in any case', async () => {
    const { user: created } = await auth.api.signUpEmail({
      body: {
        name: 'Allowed',
        email: 'Someone@EG.dk',
        password: 'long-password',
      },
    });
    expect(created.email).toBe('someone@eg.dk');
  });

  it('refuses other domains with a message naming the allowed ones', async () => {
    await expect(
      auth.api.signUpEmail({
        body: {
          name: 'Outsider',
          email: 'someone@example.com',
          password: 'long-password',
        },
      }),
    ).rejects.toThrow('Sign-up is limited to email addresses at eg.dk, eg.no.');
    const rows = await getDb()
      .select()
      .from(user)
      .where(eq(user.email, 'someone@example.com'));
    expect(rows).toEqual([]);
  });

  it('allows any domain when no allowlist is set', () => {
    expect(isEmailDomainAllowed('a@anything.org', undefined)).toBe(true);
    expect(isEmailDomainAllowed('a@anything.org', [])).toBe(true);
    expect(isEmailDomainAllowed('a@sub.eg.dk', ['eg.dk'])).toBe(false);
  });
});

describe('requireUser', () => {
  it('answers 401 with an error when there is no session', async () => {
    const result = await requireUser(requestWithCookie('/api/v2/sessions'));
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Sign in required' });
  });

  it('gives the signed-in user', async () => {
    const { user: created, cookie } = await signUpTestUser();
    expect(
      await requireUser(requestWithCookie('/api/v2/sessions', cookie)),
    ).toEqual({ id: created.id, email: created.email, name: created.name });
  });

  it('runs a wrapped handler only for a signed-in user, passing them in', async () => {
    const handler = withUser(async (_req, _context: unknown, current) =>
      Response.json({ id: current.id }),
    );
    const { user: created, cookie } = await signUpTestUser();

    expect((await handler(requestWithCookie('/x'), {})).status).toBe(401);
    const response = await handler(requestWithCookie('/x', cookie), {});
    expect(await response.json()).toEqual({ id: created.id });
  });
});
