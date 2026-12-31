import { boolean, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// Better Auth's tables (ADR-0008), in the shape its Drizzle adapter expects:
// the property names are Better Auth's field names, and `casing: 'snake_case'`
// turns them into the column names. Only src/lib/auth reads or writes them;
// the rest of the app knows a user by `user.id` alone.

/** Timestamps here are `Date`s, as Better Auth reads and writes them. */
const at = () => timestamp({ withTimezone: true, mode: 'date' });

/** A person who can sign in (see "User" in GLOSSARY.md). */
export const user = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  /** Stored lower-case by Better Auth; not verified (ADR-0008). */
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: at().notNull().defaultNow(),
  updatedAt: at().notNull().defaultNow(),
});

/** A signed-in browser; its token is the value of the session cookie. */
export const session = pgTable(
  'session',
  {
    id: text().primaryKey(),
    expiresAt: at().notNull(),
    token: text().notNull().unique(),
    createdAt: at().notNull().defaultNow(),
    updatedAt: at().notNull(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('idx_session_user').on(t.userId)],
);

/**
 * How a user signs in: `providerId` 'credential' holds the password hash;
 * a single sign-on provider would add its own row.
 */
export const account = pgTable(
  'account',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: at(),
    refreshTokenExpiresAt: at(),
    scope: text(),
    password: text(),
    createdAt: at().notNull().defaultNow(),
    updatedAt: at().notNull(),
  },
  (t) => [index('idx_account_user').on(t.userId)],
);

/** Short-lived tokens, such as for a password reset; unused for now. */
export const verification = pgTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: at().notNull(),
    createdAt: at().notNull().defaultNow(),
    updatedAt: at().notNull().defaultNow(),
  },
  (t) => [index('idx_verification_identifier').on(t.identifier)],
);
