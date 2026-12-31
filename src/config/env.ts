import { loadEnvConfig } from '@next/env';
import * as z from 'zod';

// Server-side settings, validated once at startup. Every variable is listed in .env.local.example.

// server.ts imports this before Next.js has read .env files, so load them here the same way Next does.
loadEnvConfig(process.cwd());

const EnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3456),
  /** The default data source's `.claude` folder; falls back to `~/.claude`. */
  CLAUDE_HOME: z.string().optional(),
  /** Postgres connection string, e.g. the Docker database from docker-compose.yml (ADR-0007). */
  DATABASE_URL: z.url().optional(),
  /** Folder for this machine's own files, such as local-settings.json; defaults to ./data. */
  AGENTWATCH_DATA_DIR: z.string().optional(),
  /** Fixed data sources, as `Label:/path,Label2:/path2`; replaces the default source when set. */
  AGENTWATCH_SOURCES: z.string().optional(),
  /** Base URL used in links inside Teams notifications. */
  AGENTWATCH_PUBLIC_URL: z.url().optional(),
  ALERT_CHECK_INTERVAL_MS: z.coerce.number().int().positive().default(120_000),
  /**
   * Signs session cookies (ADR-0008). Optional here so database scripts run without it,
   * but the server refuses to start when it is missing (`assertAuthConfigured`).
   */
  BETTER_AUTH_SECRET: z.preprocess(
    // An uncommented but empty line in .env.local means "not set".
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .min(32, 'must be at least 32 characters (try `openssl rand -base64 32`)')
      .optional(),
  ),
  /** The address people open AgentWatch at; defaults to http://localhost:<PORT>. */
  BETTER_AUTH_URL: z.url().optional(),
  /**
   * Comma-separated email domains allowed to sign up, such as `eg.dk,eg.no`.
   * Unset lets any address sign up.
   */
  AGENTWATCH_ALLOWED_EMAIL_DOMAINS: z
    .string()
    .optional()
    .transform((value) =>
      value
        ?.split(',')
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean),
    ),
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(vars: Record<string, string | undefined>): Env {
  const parsed = EnvSchema.safeParse(vars);
  if (!parsed.success) {
    throw new Error(
      `Invalid environment variables:\n${parsed.error.issues
        .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')}`,
    );
  }
  return parsed.data;
}

export const env = parseEnv(process.env);
