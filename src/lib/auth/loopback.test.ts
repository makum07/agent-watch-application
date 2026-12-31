import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  CLIENT_ADDRESS_HEADER,
  isLoopbackAddress,
  stampClientAddress,
} from './loopback';

describe('isLoopbackAddress', () => {
  it.each(['127.0.0.1', '127.1.2.3', '::1', '::ffff:127.0.0.1'])(
    'accepts %s',
    (address) => expect(isLoopbackAddress(address)).toBe(true),
  );

  it.each([
    '',
    undefined,
    '10.0.0.1',
    '::ffff:10.0.0.1',
    '1127.0.0.1',
    'localhost',
  ])('refuses %s', (address) => expect(isLoopbackAddress(address)).toBe(false));
});

describe('stampClientAddress', () => {
  it("replaces any address the caller sent with the socket's", () => {
    const req = {
      headers: { [CLIENT_ADDRESS_HEADER]: '127.0.0.1' },
      socket: { remoteAddress: '10.0.0.5' },
    } as unknown as IncomingMessage;
    stampClientAddress(req);
    expect(req.headers[CLIENT_ADDRESS_HEADER]).toBe('10.0.0.5');
  });
});
