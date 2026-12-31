import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

describe('parseEnv', () => {
  it('applies defaults when nothing is set', () => {
    expect(parseEnv({})).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3456,
      ALERT_CHECK_INTERVAL_MS: 120_000,
    });
  });

  it('coerces numbers and keeps optional paths', () => {
    expect(
      parseEnv({ PORT: '4000', CLAUDE_HOME: '/data/.claude' }),
    ).toMatchObject({ PORT: 4000, CLAUDE_HOME: '/data/.claude' });
  });

  it('names every invalid variable', () => {
    expect(() =>
      parseEnv({ PORT: 'abc', AGENTWATCH_PUBLIC_URL: 'not a url' }),
    ).toThrow(
      /PORT[\s\S]*AGENTWATCH_PUBLIC_URL|AGENTWATCH_PUBLIC_URL[\s\S]*PORT/,
    );
  });

  it('splits the allowed email domains and refuses a short auth secret', () => {
    expect(
      parseEnv({ AGENTWATCH_ALLOWED_EMAIL_DOMAINS: ' EG.dk, @eg.no ,' }),
    ).toMatchObject({ AGENTWATCH_ALLOWED_EMAIL_DOMAINS: ['eg.dk', 'eg.no'] });
    expect(() => parseEnv({ BETTER_AUTH_SECRET: 'short' })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });
});
