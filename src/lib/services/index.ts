import { getDatabase } from '@/lib/db/database';
import { syncModelPricing } from './pricing-sync';

let initialized = false;

export function initServices() {
  if (initialized) return;
  initialized = true;
  getDatabase();

  // Non-blocking: cost calculation already falls back to the last-synced (or
  // committed baseline) pricebank, so startup shouldn't wait on the network.
  syncModelPricing()
    .then((result) => {
      if (result.ok) {
        console.log(
          `> Model pricing synced (${result.modelCount} models, ${result.updatedAt})`,
        );
      } else {
        console.warn(`> Model pricing sync skipped: ${result.error}`);
      }
    })
    .catch((err) => console.warn('> Model pricing sync failed:', err));
}
