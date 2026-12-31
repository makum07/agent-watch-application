import { NextRequest, NextResponse } from 'next/server';
import { ingestSession } from '@/lib/services/session-ingester';
import {
  analyzeSession,
  findCriticalPath,
} from '@/lib/services/debug-analyzer';
import { computeExecutionFacts } from '@/lib/services/execution-facts';
import {
  generateHtml,
  generateMarkdown,
} from '@/features/session-analytics/server/session-export';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id } = await params;
      const format = req.nextUrl.searchParams.get('format') || 'json';
      const sourceId = req.nextUrl.searchParams.get('source') ?? undefined;
      const session = await ingestSession(user.id, id, sourceId);

      if (!session) {
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      }

      const alerts = analyzeSession(session);
      const criticalPath = findCriticalPath(session);
      const facts = await computeExecutionFacts(user.id, session);

      if (format === 'markdown') {
        const md = generateMarkdown(session, alerts, criticalPath);
        return new NextResponse(md, {
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': `attachment; filename="session-${id.slice(0, 8)}.md"`,
          },
        });
      }

      if (format === 'html') {
        const html = generateHtml(session, alerts, criticalPath);
        return new NextResponse(html, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Disposition': `attachment; filename="session-${id.slice(0, 8)}.html"`,
          },
        });
      }

      // JSON — include execution facts
      return new NextResponse(
        JSON.stringify(
          {
            session,
            alerts,
            criticalPath: criticalPath.map((a) => a.id),
            facts,
          },
          null,
          2,
        ),
        {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="session-${id.slice(0, 8)}.json"`,
          },
        },
      );
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
