import { handleAuthRequest } from '@/lib/auth/auth';

// Better Auth's own routes: sign-up, sign-in, sign-out and the session
// (ADR-0008). They are open by design; Better Auth checks each request.
export const GET = handleAuthRequest;
export const POST = handleAuthRequest;
