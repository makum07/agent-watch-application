import { http, HttpResponse } from 'msw';
import type { WorkspaceSnapshot } from '@/types/workspace';
import { db } from '../db';

// Mirrors src/app/api/v2/sessions/[id]/route.ts (GET) and src/app/api/v2/workspaces/**.

export const workspaceHandlers = [
  http.get('*/api/v2/sessions/:sessionId', ({ params }) => {
    const session = db.sessions[params.sessionId as string];
    if (!session) {
      return HttpResponse.json({ error: 'Session not found' }, { status: 404 });
    }
    return HttpResponse.json(session);
  }),

  http.get('*/api/v2/workspaces/:sessionId/latest', ({ params }) => {
    const auto = db.workspaceSnapshots.find(
      (s) => s.sessionId === params.sessionId && s.isAutoSave,
    );
    if (!auto) {
      return HttpResponse.json({ error: 'No snapshot found' }, { status: 404 });
    }
    return HttpResponse.json(auto);
  }),

  http.get('*/api/v2/workspaces/:sessionId', ({ params }) =>
    HttpResponse.json({
      snapshots: db.workspaceSnapshots.filter(
        (s) => s.sessionId === params.sessionId && !s.isAutoSave,
      ),
    }),
  ),

  http.post('*/api/v2/workspaces/:sessionId', async ({ params, request }) => {
    const snapshot = (await request.json()) as WorkspaceSnapshot;
    snapshot.sessionId = params.sessionId as string;
    db.workspaceSnapshots = [
      snapshot,
      ...db.workspaceSnapshots.filter(
        (s) =>
          !(
            snapshot.isAutoSave &&
            s.isAutoSave &&
            s.sessionId === snapshot.sessionId
          ),
      ),
    ];
    return HttpResponse.json(snapshot);
  }),

  http.delete('*/api/v2/workspaces/:sessionId/:snapshotId', ({ params }) => {
    const before = db.workspaceSnapshots.length;
    db.workspaceSnapshots = db.workspaceSnapshots.filter(
      (s) => !(s.id === params.snapshotId && s.sessionId === params.sessionId),
    );
    if (db.workspaceSnapshots.length === before) {
      return HttpResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return HttpResponse.json({ ok: true });
  }),
];
