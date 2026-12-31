import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { userPreferences } from '@/lib/db/schema/settings';
import {
  getPreference,
  getPreferences,
  isPreferenceKey,
  setPreference,
} from './preferences';

beforeEach(async () => {
  await getDb().delete(userPreferences);
});

describe('preferences', () => {
  it('returns the defaults before anything is set', async () => {
    expect(await getPreference('alertCostThreshold')).toBe(5);
    expect(await getPreferences()).toMatchObject({
      alertCostThreshold: 5,
      teamsWebhookUrl: '',
    });
  });

  it('stores each value with its type and overwrites it on the next set', async () => {
    await setPreference('alertCostThreshold', 12.5);
    await setPreference('alwaysResumeWorkspace', true);
    await setPreference('teamsWebhookUrl', 'https://example.test/hook');
    await setPreference('alertCostThreshold', 20);

    expect(await getPreference('alertCostThreshold')).toBe(20);
    expect(await getPreferences()).toMatchObject({
      alertCostThreshold: 20,
      alwaysResumeWorkspace: true,
      teamsWebhookUrl: 'https://example.test/hook',
      sidebarWidth: 280,
    });
  });

  it('ignores stored keys that are no longer preferences', async () => {
    await getDb()
      .insert(userPreferences)
      .values({ key: 'retired', value: 1, updatedAt: 1 });

    expect(await getPreferences()).not.toHaveProperty('retired');
  });

  it('knows which keys are preferences', () => {
    expect(isPreferenceKey('teamsWebhookUrl')).toBe(true);
    expect(isPreferenceKey('customSources')).toBe(false);
    expect(isPreferenceKey('toString')).toBe(false);
  });
});
