import { expect, test } from '@playwright/test';
import { signIn, signUp, uniqueEmail } from '../auth-helpers';

// Sign-in itself, so these tests start signed out.
test.use({ storageState: { cookies: [], origins: [] } });

/** Whether a WebSocket to /ws opens from the page's current cookies. */
function openWebSocket(page: import('@playwright/test').Page) {
  return page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const ws = new WebSocket(`ws://${location.host}/ws`);
        ws.onopen = () => {
          ws.close();
          resolve('open');
        };
        ws.onerror = () => resolve('refused');
      }),
  );
}

test('sends a signed-out visitor to sign-in, then back where they were going', async ({
  page,
}) => {
  await page.goto('/alerts');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Falerts$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  await page.getByRole('link', { name: 'Sign up' }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=%2Falerts$/);
  await page.getByLabel('Name').fill('Redirected User');
  await page.getByLabel('Email').fill(uniqueEmail('redirect'));
  await page.getByLabel('Password').fill('correct-horse-battery');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/alerts$/);
  await expect(
    page.getByRole('heading', { name: 'Threshold Alerts' }),
  ).toBeVisible();
});

test('answers API calls and WebSocket upgrades without a session with 401', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/v2/sessions');
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: 'Sign in required' });

  await page.goto('/sign-in');
  expect(await openWebSocket(page)).toBe('refused');

  await signUp(page, { name: 'Socket User', email: uniqueEmail('socket') });
  expect(await openWebSocket(page)).toBe('open');
});

test('signs up, signs out and signs in again', async ({ page }) => {
  const email = uniqueEmail('cycle');
  await signUp(page, { name: 'Cycle User', email });

  await page.getByRole('button', { name: 'Account' }).click();
  await expect(page.getByText('Cycle User')).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  // Signed out means signed out: Home sends the visitor back to sign-in.
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);

  await signIn(page, { email });
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Account' }).click();
  await expect(page.getByText(email)).toBeVisible();
});

test('shows an error for a wrong password', async ({ page }) => {
  const email = uniqueEmail('wrong');
  await signUp(page, { name: 'Wrong Password', email });
  await page.context().clearCookies();

  await page.goto('/sign-in');
  await signIn(page, { email, password: 'not-the-password' });

  // Next.js has its own role=alert route announcer, so find the message by its text.
  await expect(page.getByText('Invalid email or password')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});
