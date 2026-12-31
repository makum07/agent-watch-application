import { NextResponse } from 'next/server';
import { withUser } from '@/lib/auth/current-user';

/** The signed-in user, for the account menu. */
export const GET = withUser(async (_req, _context, user) =>
  NextResponse.json(user),
);
