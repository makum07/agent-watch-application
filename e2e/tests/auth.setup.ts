import { expect, test as setup } from '@playwright/test';
import { SIGNED_IN_STATE, signUp, uniqueEmail } from '../auth-helpers';

/** The fixture session the smoke tests browse (e2e/fixtures). */
const SHARED_SESSION = '0f3c2a10-5b7e-4c1d-9a2e-3d4f5a6b7c8d';

// Every page needs a signed-in user (ADR-0008). Sign up once, and save the
// session cookie for the other tests.
setup('sign up a user', async ({ page }) => {
  await signUp(page, { name: 'E2E User', email: uniqueEmail() });
  // A session belongs to the first user who indexes it (ADR-0009), and a
  // search by any user indexes sessions nobody has opened. Index the smoke
  // tests' session now, so it is this user's whatever runs first. Reading
  // its agents indexes it without recording an open, so Home still shows it
  // as never opened, as the smoke tests expect.
  const indexed = await page.request.get(
    `/api/v2/sessions/${SHARED_SESSION}/agents`,
  );
  expect(indexed.status()).toBe(200);
  await page.context().storageState({ path: SIGNED_IN_STATE });
});
