import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '@/config/env';

// The one connection to Postgres (ADR-0007). Local development points
// DATABASE_URL at the Docker database (`npm run db:up`); the cloud
// deployment points it at the managed database. Nothing else changes.

let db: NodePgDatabase | undefined;

export function getDb(): NodePgDatabase {
  if (db) return db;
  if (!env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Run `npm run db:up` and copy DATABASE_URL from .env.local.example into .env.local.',
    );
  }
  // snake_case maps the schema's camelCase properties to the database's
  // column names; drizzle.config.ts uses the same setting.
  db = drizzle({
    client: new Pool({ connectionString: env.DATABASE_URL }),
    casing: 'snake_case',
  });
  return db;
}
