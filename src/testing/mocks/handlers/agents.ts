import { http, HttpResponse } from 'msw';
import { db } from '../db';

// Mirrors the session routes the agent view reads: agent messages, agent artifacts,
// the context graph and session file contents.

export const agentsHandlers = [
  http.get('*/api/v2/sessions/:sessionId/agent-messages', ({ request }) => {
    const url = new URL(request.url);
    const agentId = url.searchParams.get('agentId') ?? '';
    const page = Number(url.searchParams.get('page') ?? 0);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const all = db.agentMessages[agentId] ?? [];
    const messages = all.slice(page * limit, (page + 1) * limit);
    return HttpResponse.json({
      messages,
      total: all.length,
      hasMore: (page + 1) * limit < all.length,
      page,
    });
  }),

  http.get(
    '*/api/v2/sessions/:sessionId/agents/:agentId/artifacts',
    ({ params }) => {
      return HttpResponse.json({
        artifacts: db.agentArtifacts[params.agentId as string] ?? [],
      });
    },
  ),

  http.get('*/api/v2/sessions/:sessionId/context-graph', () =>
    HttpResponse.json({ graph: db.contextGraph }),
  ),

  http.get('*/api/v2/sessions/:sessionId/file', ({ request }) => {
    const filePath = new URL(request.url).searchParams.get('path') ?? '';
    const content = db.files[filePath];
    return content === undefined
      ? HttpResponse.json({ error: 'File not found' }, { status: 404 })
      : HttpResponse.json({ content });
  }),
];
