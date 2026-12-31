import { test as setup } from '@playwright/test';
import { SIGNED_IN_STATE, signUp, uniqueEmail } from '../auth-helpers';

// Every page needs a signed-in user (ADR-0008). Sign up once, and save the
// session cookie for the other tests.
setup('sign up a user', async ({ page }) => {
  await signUp(page, { name: 'E2E User', email: uniqueEmail() });
  await page.context().storageState({ path: SIGNED_IN_STATE });
});
