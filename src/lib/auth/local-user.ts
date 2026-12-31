import { claimUnownedData } from '@/lib/db/claim-unowned-data';
import { readLocalSettings, updateLocalSettings } from '@/lib/local-settings';
import { getSources } from '@/lib/sources';

// "This machine's user" (ADR-0008): the server also works with no request
// behind it, such as the threshold monitor, and that work runs as the user
// who last signed in here. It is kept in this machine's local settings, not
// in the shared database, because each laptop has its own.

/**
 * Called on every sign-in on this machine. The first one (no local user
 * recorded yet) also claims every row with no owner from this machine's
 * data sources (ADR-0009), before the user is recorded: if the claim
 * fails, the next sign-in tries again.
 */
export async function recordSignIn(userId: string): Promise<void> {
  if (!readLocalSettings().localUserId) {
    await claimUnownedData(
      userId,
      getSources().map((source) => source.id),
    );
  }
  recordLocalUser(userId);
}

export function recordLocalUser(userId: string): void {
  if (readLocalSettings().localUserId === userId) return;
  updateLocalSettings({ localUserId: userId });
}

/** The user background work runs as, or null when nobody has signed in here yet. */
export function getLocalUserId(): string | null {
  return readLocalSettings().localUserId ?? null;
}
