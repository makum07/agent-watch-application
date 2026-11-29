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

test('adds feedback on an agent and opens the review panel', async ({
  page,
}) => {
  await page.goto(`/session/${sessionId}/workspace`);

  // The earlier test saved a workspace layout; start fresh so the agent view opens.
  await page.getByRole('button', { name: 'Start fresh' }).click();

  // The agent view's Feedback tab comes from the feedback feature, wired in by the workspace.
  await page.getByRole('button', { name: 'Feedback', exact: true }).click();
  await page
    .getByRole('textbox')
    .fill('Run the health check against staging too');
  await page.getByRole('button', { name: /Add Feedback/ }).click();
  await expect(
    page.getByText('Run the health check against staging too'),
  ).toBeVisible();

  await page.getByRole('button', { name: /Review/ }).click();
  await expect(page.getByText('Feedback Review')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Apply Improvements\s*\(1\)/ }),
  ).toBeVisible();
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

test('the alerts page loads', async ({ page }) => {
  await page.goto('/alerts');
  await expect(
    page.getByRole('heading', { name: 'Threshold Alerts' }),
  ).toBeVisible();
});

test('syncs the skills a session ran and opens one', async ({ page }) => {
  await page.goto('/skills');

  // Sync re-indexes the fixture session, which invokes the api-conventions skill.
  await page.getByRole('button', { name: 'Sync' }).click();
  const card = page.getByRole('link', { name: /api-conventions/ });
  await expect(card).toBeVisible({ timeout: 15_000 });

  await card.click();
  await expect(
    page.getByRole('heading', { name: '/api-conventions' }),
  ).toBeVisible();

  await page.getByRole('tab', { name: 'Executions' }).click();
  await expect(page.getByText('1 execution')).toBeVisible();

  // The analysis prompt is built from the real skill data (no Claude CLI needed to preview it).
  await page.getByRole('tab', { name: 'Analysis' }).click();
  await page.getByRole('button', { name: /Preview Prompt/ }).click();
  await expect(page.getByText(/chars$/)).toBeVisible({ timeout: 15_000 });
});
