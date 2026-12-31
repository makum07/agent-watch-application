import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { userPreferences } from '@/lib/db/schema/settings';
import {
  getPreference,
  getPreferences,
  isPreferenceKey,
  setPreference,
} from './preferences';
import { createTestUser } from '@/testing/users';

let me: string;
beforeAll(async () => {
  me = await createTestUser();
});

beforeEach(async () => {
  await getDb().delete(userPreferences);
});

describe('preferences', () => {
  it('returns the defaults before anything is set', async () => {
    expect(await getPreference(me, 'alertCostThreshold')).toBe(5);
    expect(await getPreferences(me)).toMatchObject({
      alertCostThreshold: 5,
      teamsWebhookUrl: '',
    });
  });

  it('stores each value with its type and overwrites it on the next set', async () => {
    await setPreference(me, 'alertCostThreshold', 12.5);
    await setPreference(me, 'alwaysResumeWorkspace', true);
    await setPreference(me, 'teamsWebhookUrl', 'https://example.test/hook');
    await setPreference(me, 'alertCostThreshold', 20);

    expect(await getPreference(me, 'alertCostThreshold')).toBe(20);
    expect(await getPreferences(me)).toMatchObject({
      alertCostThreshold: 20,
      alwaysResumeWorkspace: true,
      teamsWebhookUrl: 'https://example.test/hook',
      sidebarWidth: 280,
    });
  });

  it('ignores stored keys that are no longer preferences', async () => {
    await getDb()
      .insert(userPreferences)
      .values({ userId: me, key: 'retired', value: 1, updatedAt: 1 });

    expect(await getPreferences(me)).not.toHaveProperty('retired');
  });

  it("are each user's own", async () => {
    const other = await createTestUser();
    await setPreference(me, 'alertCostThreshold', 12.5);
    await setPreference(other, 'alertCostThreshold', 40);

    expect(await getPreference(me, 'alertCostThreshold')).toBe(12.5);
    expect(await getPreference(other, 'alertCostThreshold')).toBe(40);
    expect(
      (await getPreferences(await createTestUser())).alertCostThreshold,
    ).toBe(5);
  });

  it('knows which keys are preferences', () => {
    expect(isPreferenceKey('teamsWebhookUrl')).toBe(true);
    expect(isPreferenceKey('customSources')).toBe(false);
    expect(isPreferenceKey('toString')).toBe(false);
  });
});
