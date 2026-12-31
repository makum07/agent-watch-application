import { http, HttpResponse } from 'msw';
import { db } from '../db';

// Mirrors Better Auth's routes under /api/auth (src/app/api/auth/[...all]),
// with the error bodies it sends, and src/app/api/v2/me/route.ts.

type Credentials = { name?: string; email: string; password: string };

const publicUser = ({ id, email, name }: (typeof db.users)[number]) => ({
  id,
  email,
  name,
});

export const authHandlers = [
  http.post('*/api/auth/sign-in/email', async ({ request }) => {
    const { email, password } = (await request.json()) as Credentials;
    const user = db.users.find(
      (u) => u.email === email.toLowerCase() && u.password === password,
    );
    if (!user) {
      return HttpResponse.json(
        {
          code: 'INVALID_EMAIL_OR_PASSWORD',
          message: 'Invalid email or password',
        },
        { status: 401 },
      );
    }
    db.currentUser = publicUser(user);
    return HttpResponse.json({ redirect: false, token: 't', user });
  }),

  http.post('*/api/auth/sign-up/email', async ({ request }) => {
    const { name, email, password } = (await request.json()) as Credentials;
    if (db.users.some((u) => u.email === email.toLowerCase())) {
      return HttpResponse.json(
        {
          code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
          message: 'User already exists. Use another email.',
        },
        { status: 422 },
      );
    }
    const user = {
      id: `user-${db.users.length + 1}`,
      email: email.toLowerCase(),
      name: name ?? '',
      password,
    };
    db.users = [...db.users, user];
    db.currentUser = publicUser(user);
    return HttpResponse.json({ token: 't', user: publicUser(user) });
  }),

  http.post('*/api/auth/sign-out', () => {
    db.currentUser = null;
    return HttpResponse.json({ success: true });
  }),

  http.get('*/api/v2/me', () =>
    db.currentUser
      ? HttpResponse.json(db.currentUser)
      : HttpResponse.json({ error: 'Sign in required' }, { status: 401 }),
  ),
];
