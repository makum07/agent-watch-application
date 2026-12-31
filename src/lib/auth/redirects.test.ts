import { describe, expect, it } from 'vitest';
import { isPublicPage, safeNextPath } from './redirects';

describe('isPublicPage', () => {
  it('opens only the sign-in and sign-up pages', () => {
    expect(isPublicPage('/sign-in')).toBe(true);
    expect(isPublicPage('/sign-up/')).toBe(true);
    expect(isPublicPage('/')).toBe(false);
    expect(isPublicPage('/skills')).toBe(false);
    expect(isPublicPage('/sign-in-elsewhere')).toBe(false);
  });
});

describe('safeNextPath', () => {
  it('keeps a path inside the app, with its query', () => {
    expect(safeNextPath('/session/abc/workspace?tab=files')).toBe(
      '/session/abc/workspace?tab=files',
    );
  });

  it.each([
    null,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'skills',
    '/sign-in',
  ])('sends %s to Home', (next) => {
    expect(safeNextPath(next)).toBe('/');
  });
});
