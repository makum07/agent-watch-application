import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { env } from '@/config/env';
import { getDb } from '@/lib/db/client';
import { account, session, user, verification } from '@/lib/db/schema/auth';
import { recordSignIn } from './local-user';
import { MIN_PASSWORD_LENGTH } from './rules';

// Sign-in (ADR-0008). This folder is the only code that knows Better Auth:
// everything else asks it for the signed-in user's `{ id, email, name }`, so
// single sign-on can replace email and password later without touching the
// rest of the app.

/** The cookie names start with this, e.g. `agentwatch.session_token`. */
export const COOKIE_PREFIX = 'agentwatch';

export interface AuthOptions {
  secret: string;
  baseURL: string;
  /** Lower-case domains allowed to sign up; empty or undefined allows any. */
  allowedEmailDomains?: string[];
}

/** Whether `email` may sign up under the domain allowlist. */
export function isEmailDomainAllowed(
  email: string,
  allowedDomains: string[] | undefined,
): boolean {
  if (!allowedDomains?.length) return true;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return allowedDomains.includes(domain);
}

export function createAuth({
  secret,
  baseURL,
  allowedEmailDomains,
}: AuthOptions) {
  const local = new URL(baseURL);
  // The same app is often opened as 127.0.0.1 as well as localhost; both are
  // this machine, so accept sign-in from either.
  const trustedOrigins =
    local.hostname === 'localhost'
      ? [local.origin, `${local.protocol}//127.0.0.1:${local.port}`]
      : [local.origin];

  return betterAuth({
    appName: 'AgentWatch',
    secret,
    baseURL,
    trustedOrigins,
    database: drizzleAdapter(getDb(), {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    },
    advanced: { cookiePrefix: COOKIE_PREFIX },
    telemetry: { enabled: false },
    databaseHooks: {
      user: {
        create: {
          // A hook on user creation, not on the sign-up route, so any later
          // way of creating users obeys the allowlist too.
          before: async (newUser) => {
            if (!isEmailDomainAllowed(newUser.email, allowedEmailDomains)) {
              throw new APIError('FORBIDDEN', {
                message: `Sign-up is limited to email addresses at ${allowedEmailDomains!.join(', ')}.`,
              });
            }
          },
        },
      },
      session: {
        create: {
          // Every sign-in, including the one right after sign-up. The
          // first one on this machine claims the data written before
          // sign-in existed (ADR-0009).
          after: async (newSession) => {
            await recordSignIn(newSession.userId);
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Stops the server at start-up when sign-in cannot work. */
export function assertAuthConfigured(): void {
  if (!env.BETTER_AUTH_SECRET) {
    throw new Error(
      'BETTER_AUTH_SECRET is not set. Add a long random value to .env.local, for example the output of `openssl rand -base64 32` (see .env.local.example).',
    );
  }
}

let instance: Auth | undefined;

/**
 * The app's Better Auth instance, created on first use so that importing
 * this module (as `next build` does) needs no database or secret.
 */
export function getAuth(): Auth {
  if (!instance) {
    assertAuthConfigured();
    instance = createAuth({
      secret: env.BETTER_AUTH_SECRET!,
      baseURL: env.BETTER_AUTH_URL ?? `http://localhost:${env.PORT}`,
      allowedEmailDomains: env.AGENTWATCH_ALLOWED_EMAIL_DOMAINS,
    });
  }
  return instance;
}

/** Serves Better Auth's routes, mounted at /api/auth/[...all]. */
export function handleAuthRequest(request: Request): Promise<Response> {
  return getAuth().handler(request);
}
