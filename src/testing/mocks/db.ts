import type { SourceStatus } from '@/features/sources/types/source-status';

// In-memory state behind the MSW handlers; reset before every test.

export type MockDb = {
  sources: SourceStatus[];
};

function initialDb(): MockDb {
  return {
    sources: [{ id: 'default', label: 'Default', path: '/home/dev/.claude', available: true, removable: false }],
  };
}

export const db: MockDb = initialDb();

export function resetDb() {
  Object.assign(db, initialDb());
}
