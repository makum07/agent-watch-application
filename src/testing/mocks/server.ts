import { setupServer } from 'msw/node';
import { sourcesHandlers } from './handlers/sources';

export const handlers = [...sourcesHandlers];

export const server = setupServer(...handlers);
