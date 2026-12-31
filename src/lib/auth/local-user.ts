import { readLocalSettings, updateLocalSettings } from '@/lib/local-settings';

// "This machine's user" (ADR-0008): the server also works with no request
// behind it, such as the threshold monitor, and that work runs as the user
// who last signed in here. It is kept in this machine's local settings, not
// in the shared database, because each laptop has its own.

/** Called on every sign-in on this machine. */
export function recordLocalUser(userId: string): void {
  if (readLocalSettings().localUserId === userId) return;
  updateLocalSettings({ localUserId: userId });
}

/** The user background work runs as, or null when nobody has signed in here yet. */
export function getLocalUserId(): string | null {
  return readLocalSettings().localUserId ?? null;
}
