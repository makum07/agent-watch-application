import { describe, expect, it } from 'vitest';
import { db, testUser } from '@/testing/mocks/db';
import { router } from '@/testing/setup-tests';
import { renderApp, screen, waitFor } from '@/testing/test-utils';
import { AccountMenu } from './account-menu';
import { SignInForm } from './sign-in-form';
import { SignUpForm } from './sign-up-form';

describe('sign-in form', () => {
  it('asks for an email and password before calling the server', async () => {
    const { user } = renderApp(<SignInForm next="/" />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('Enter a valid email address'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('shows the error for a wrong password and stays on the page', async () => {
    const { user } = renderApp(<SignInForm next="/" />);

    await user.type(screen.getByLabelText('Email'), testUser.email);
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password',
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('signs in and goes on to the page the visitor asked for', async () => {
    db.currentUser = null;
    const { user } = renderApp(<SignInForm next="/skills" />);

    await user.type(screen.getByLabelText('Email'), testUser.email);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/skills'));
    expect(db.currentUser).toEqual(testUser);
  });

  it('links to sign-up, keeping where to go next', () => {
    renderApp(<SignInForm next="/skills" />);
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute(
      'href',
      '/sign-up?next=%2Fskills',
    );
  });
});

describe('sign-up form', () => {
  it('asks for a name and a long enough password', async () => {
    const { user } = renderApp(<SignUpForm next="/" />);

    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your name')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters')).toBeInTheDocument();
    expect(db.users).toHaveLength(1);
  });

  it('shows the error when the email already has an account', async () => {
    const { user } = renderApp(<SignUpForm next="/" />);

    await user.type(screen.getByLabelText('Name'), 'Someone');
    await user.type(screen.getByLabelText('Email'), testUser.email);
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'User already exists. Use another email.',
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('creates the account, signs in and goes on', async () => {
    const { user } = renderApp(<SignUpForm next="/alerts" />);

    await user.type(screen.getByLabelText('Name'), 'New Person');
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/alerts'));
    expect(db.currentUser).toMatchObject({
      name: 'New Person',
      email: 'new@example.com',
    });
  });
});

describe('account menu', () => {
  it('shows who is signed in and signs out', async () => {
    const { user } = renderApp(<AccountMenu />);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute(
        'title',
        'Dev User (dev@example.com)',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(await screen.findByText('Dev User')).toBeInTheDocument();
    expect(screen.getByText('dev@example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/sign-in'),
    );
    expect(db.currentUser).toBeNull();
  });
});
