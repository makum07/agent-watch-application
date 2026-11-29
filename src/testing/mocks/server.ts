import { setupServer } from 'msw/node';
import { agentsHandlers } from './handlers/agents';
import { alertsHandlers } from './handlers/alerts';
import { historyHandlers } from './handlers/history';
import { sourcesHandlers } from './handlers/sources';

export const handlers = [...agentsHandlers, ...alertsHandlers, ...historyHandlers, ...sourcesHandlers];

export const server = setupServer(...handlers);
