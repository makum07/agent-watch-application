import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { createElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { resetDb } from './mocks/db';
import { server } from './mocks/server';

// Next's router needs the app router context, which tests don't have.
export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
};

vi.mock('next/navigation', async () => {
  const actual =
    await vi.importActual<typeof import('next/navigation')>('next/navigation');
  return {
    ...actual,
    useRouter: () => router,
    usePathname: () => '/',
    useSearchParams: () => new URLSearchParams(),
  };
});

// next/font loaders only run under Next's compiler; any font is a plain class name here.
vi.mock('next/font/google', () => ({
  Space_Grotesk: () => ({ className: 'font', variable: '--font', style: {} }),
}));

// Static image imports are plain strings outside Next's bundler, which next/image rejects.
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string | { src: string }; alt: string }) =>
    createElement('img', { src: typeof src === 'string' ? src : src.src, alt }),
}));

// jsdom's Blob, File and FormData can't be sent by Node's fetch (an upload hangs or loses
// its filename), so UI tests use Node's own, which fetch and MSW read natively.
const NodeFormData = (await new Response(new URLSearchParams()).formData())
  .constructor as typeof FormData;

// Node's own localStorage global (no backing file in tests) shadows jsdom's; use an in-memory one.
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('FormData', NodeFormData);
  // jsdom has no layout engine; components that measure themselves need a stand-in.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // Nor scrolling; the stream logs auto-scroll as entries arrive.
  Element.prototype.scrollTo = () => {};
  resetDb();
  document.cookie = 'aw-source=; max-age=0; path=/';
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());
