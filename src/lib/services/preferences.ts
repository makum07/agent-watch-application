import { and, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { userPreferences } from '@/lib/db/schema/settings';

// Settings each user changes in the app, kept in Postgres per user
// (ADR-0009). Settings that describe this machine (its data source folders)
// are in local-settings.ts.

export interface UserPreferences {
  alwaysResumeWorkspace: boolean;
  defaultLayoutPreset: string;
  sidebarWidth: number;
  maxPinnedSessions: number;
  theme: 'dark';
  alertCostThreshold: number;
  alertDurationThresholdHours: number;
  teamsWebhookUrl: string;
}

const DEFAULTS: UserPreferences = {
  alwaysResumeWorkspace: false,
  defaultLayoutPreset: 'single',
  sidebarWidth: 280,
  maxPinnedSessions: 10,
  theme: 'dark',
  alertCostThreshold: 5,
  alertDurationThresholdHours: 0,
  teamsWebhookUrl: '',
};

export function isPreferenceKey(key: string): key is keyof UserPreferences {
  return Object.hasOwn(DEFAULTS, key);
}

/** Every preference, with the default for any the user has not set. */
export async function getPreferences(userId: string): Promise<UserPreferences> {
  const rows = await getDb()
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId));
  const prefs: Record<string, unknown> = { ...DEFAULTS };
  for (const row of rows) {
    if (isPreferenceKey(row.key)) prefs[row.key] = row.value;
  }
  return prefs as unknown as UserPreferences;
}

export async function getPreference<K extends keyof UserPreferences>(
  userId: string,
  key: K,
): Promise<UserPreferences[K]> {
  const [row] = await getDb()
    .select({ value: userPreferences.value })
    .from(userPreferences)
    .where(
      and(eq(userPreferences.userId, userId), eq(userPreferences.key, key)),
    );
  return row ? (row.value as UserPreferences[K]) : DEFAULTS[key];
}

export async function setPreference<K extends keyof UserPreferences>(
  userId: string,
  key: K,
  value: UserPreferences[K],
): Promise<void> {
  const updatedAt = Date.now();
  await getDb()
    .insert(userPreferences)
    .values({ userId, key, value, updatedAt })
    .onConflictDoUpdate({
      target: [userPreferences.userId, userPreferences.key],
      set: { value, updatedAt },
    });
}
