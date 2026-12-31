import { setupServer } from 'msw/node';
import { agentsHandlers } from './handlers/agents';
import { authHandlers } from './handlers/auth';
import { alertsHandlers } from './handlers/alerts';
import { executionAnalysisHandlers } from './handlers/execution-analysis';
import { feedbackHandlers } from './handlers/feedback';
import { historyHandlers } from './handlers/history';
import { sessionAnalyticsHandlers } from './handlers/session-analytics';
import { skillsHandlers } from './handlers/skills';
import { sourcesHandlers } from './handlers/sources';
import { workspaceHandlers } from './handlers/workspace';

export const handlers = [
  ...agentsHandlers,
  ...authHandlers,
  ...alertsHandlers,
  ...executionAnalysisHandlers,
  ...feedbackHandlers,
  ...historyHandlers,
  ...sessionAnalyticsHandlers,
  ...skillsHandlers,
  ...sourcesHandlers,
  ...workspaceHandlers,
];

export const server = setupServer(...handlers);
