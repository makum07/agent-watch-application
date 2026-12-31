import path from 'node:path';
import { expect, type Page } from '@playwright/test';

// Signing up and in through the real pages, for the end-to-end tests.

export const PASSWORD = 'correct-horse-battery';

/**
 * Where the setup project (tests/auth.setup.ts) saves the signed-in user's
 * cookies; e2e/.tmp is emptied at the start of every run.
 */
export const SIGNED_IN_STATE = path.resolve('e2e/.tmp/signed-in.json');

/** A new address each call, so tests never collide on an existing account. */
export function uniqueEmail(prefix = 'e2e'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function signUp(
  page: Page,
  { name, email }: { name: string; email: string },
): Promise<void> {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  // The dev server compiles Home on its first visit, which can take a while.
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}

export async function signIn(
  page: Page,
  { email, password = PASSWORD }: { email: string; password?: string },
): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
