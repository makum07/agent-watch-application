import { expect, test, type Page } from '@playwright/test';
import { signUp, uniqueEmail } from '../auth-helpers';

// Every record belongs to a user (ADR-0009): two people signed in to the
// same AgentWatch, each in their own browser, never see each other's
// sessions. The session below is in e2e/fixtures and no other test opens it,
// so the first user to open it here owns it.

test.use({ storageState: { cookies: [], origins: [] } });

const sessionId = '7c1e9b42-3f5a-4d8e-b6a1-2e9f0c4d5a6b';
const title = /Rotate the zebrafish signing keys/;

/** Types into the session search and waits for the server's answer. */
async function search(page: Page, text: string) {
  const answer = page.waitForResponse(
    (r) => r.url().includes('/api/v2/history?q=') && r.status() === 200,
  );
  await page.getByPlaceholder(/Search sessions/).fill(text);
  return (await (await answer).json()) as {
    sessions: { sessionId: string }[];
  };
}

test("a user cannot see another user's session in the list, by search or by URL", async ({
  browser,
}) => {
  const ada = await (await browser.newContext()).newPage();
  const bob = await (await browser.newContext()).newPage();

  // Ada opens the session, which makes it hers.
  await signUp(ada, { name: 'Ada', email: uniqueEmail('ada') });
  await ada.goto(`/session/${sessionId}/workspace`);
  await ada.getByRole('button', { name: 'Conversation' }).click();
  await expect(
    ada.getByText('Rotated the zebrafish signing keys.'),
  ).toBeVisible({ timeout: 15_000 });
  await ada.goto('/');
  // In Recently Opened, and under its project.
  await expect(ada.getByRole('heading', { name: title })).toBeVisible();
  await expect(ada.getByRole('button', { name: /private-app/ })).toBeVisible();
  expect((await search(ada, 'zebrafish')).sessions).toEqual([
    expect.objectContaining({ sessionId }),
  ]);

  // Bob, signed in at the same time on the same AgentWatch, sees none of it.
  await signUp(bob, { name: 'Bob', email: uniqueEmail('bob') });
  await expect(bob.getByRole('button', { name: 'Account' })).toBeVisible();
  // Every fixture session is someone else's by now, so Home is empty.
  await expect(bob.getByText('No sessions here yet')).toBeVisible();
  await expect(bob.getByText(title)).toHaveCount(0);
  await expect(bob.getByRole('button', { name: /private-app/ })).toHaveCount(0);
  await expect(bob.locator(`a[href*="${sessionId}"]`)).toHaveCount(0);

  expect((await search(bob, 'zebrafish')).sessions).toEqual([]);
  await expect(bob.getByText(title)).toHaveCount(0);

  await bob.goto(`/session/${sessionId}/workspace`);
  await expect(bob.getByText('Session not found')).toBeVisible({
    timeout: 15_000,
  });
  const direct = await bob.request.get(`/api/v2/sessions/${sessionId}`);
  expect(direct.status()).toBe(404);

  // And Ada still has it.
  const own = await ada.request.get(`/api/v2/sessions/${sessionId}`);
  expect(own.status()).toBe(200);
});
