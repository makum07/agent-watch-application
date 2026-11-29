import { expect, test } from '@playwright/test';

const sessionId = '0f3c2a10-5b7e-4c1d-9a2e-3d4f5a6b7c8d';

test('browses from the home page into a session workspace', async ({
  page,
}) => {
  await page.goto('/');

  await page.getByRole('button', { name: /demo-app/ }).click();
  const card = page.getByRole('link', { name: /Add a health check endpoint/ });
  await expect(card).toBeVisible();

  await card.click();
  await expect(page).toHaveURL(new RegExp(`/session/${sessionId}/workspace`));
  // The orchestrator opens in a pane; its conversation loads through the agents feature's API.
  await page.getByRole('button', { name: 'Conversation' }).click();
  await expect(
    page.getByText('Added the health check in src/health.ts.'),
  ).toBeVisible({ timeout: 15_000 });

  // The pin toggle reads and writes session history through the sessions feature.
  await page.getByRole('button', { name: 'Pin' }).click();
  await expect(page.getByRole('button', { name: 'Unpin' })).toBeVisible();

  // Session analytics views load through their React Query hooks.
  await page.getByRole('button', { name: 'Files' }).click();
  await expect(page.getByText('health.ts').first()).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Analytics' }).click();
  await expect(page.getByText('Summary').first()).toBeVisible({
    timeout: 15_000,
  });

  // Execution analysis builds its prompt from the real session (no Claude CLI needed to preview it).
  await page.getByRole('button', { name: /Preview Prompt/ }).click();
  await expect(page.getByText(/chars$/)).toBeVisible({ timeout: 15_000 });
});

test('adds and removes a data source', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Data Sources' }).click();

  await page.getByLabel('Label').fill('Second');
  await page.getByLabel(/path to/i).fill('/tmp/second/.claude');
  await page.getByRole('button', { name: 'Add' }).click();

  const row = page.getByText('/tmp/second/.claude');
  await expect(row).toBeVisible();
  // With two sources the switcher appears in the top bar.
  await expect(page.getByRole('button', { name: /^Second/ })).toBeVisible();

  await page.getByTitle('Remove source').click();
  await expect(row).toBeHidden();
});

test('the alerts and skills pages load', async ({ page }) => {
  await page.goto('/alerts');
  await expect(
    page.getByRole('heading', { name: 'Threshold Alerts' }),
  ).toBeVisible();

  await page.goto('/skills');
  await expect(page).toHaveURL(/\/skills$/);
});
