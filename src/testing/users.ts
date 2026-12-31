import { randomUUID } from 'node:crypto';
import { getDb } from '@/lib/db/client';
import { user } from '@/lib/db/schema/auth';

// Users for server tests that call services directly. Writing the row is
// enough there: services know a user by id alone (ADR-0008). Tests of
// sign-in itself use signUpTestUser in ./auth.ts instead.

/** Inserts a user and returns their id. */
export async function createTestUser(name = 'Test User'): Promise<string> {
  const id = randomUUID();
  await getDb()
    .insert(user)
    .values({ id, name, email: `${id}@example.com`, updatedAt: new Date() });
  return id;
}
