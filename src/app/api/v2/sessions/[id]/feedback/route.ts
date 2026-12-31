import { NextRequest, NextResponse } from 'next/server';
import {
  createFeedbackItem,
  deleteFeedbackItem,
  listFeedbackItems,
  updateFeedbackItem,
} from '@/features/feedback/server/feedback-items';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;
      return NextResponse.json({
        items: await listFeedbackItems(user.id, sessionId),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const POST = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;
      const body = await req.json();

      if (!body.agentId || !body.category || !body.text?.trim()) {
        return NextResponse.json(
          { error: 'agentId, category and text are required' },
          { status: 400 },
        );
      }

      const item = await createFeedbackItem(user.id, sessionId, body);
      if (!item)
        return NextResponse.json(
          { error: 'Session not found' },
          { status: 404 },
        );
      return NextResponse.json(item, { status: 201 });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const PATCH = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;
      const itemId = req.nextUrl.searchParams.get('itemId');
      if (!itemId) {
        return NextResponse.json(
          { error: 'itemId query param required' },
          { status: 400 },
        );
      }
      const body = await req.json();
      if (!body.text?.trim() && !body.category) {
        return NextResponse.json(
          { error: 'text or category required' },
          { status: 400 },
        );
      }
      const item = await updateFeedbackItem(user.id, sessionId, itemId, body);
      if (!item)
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json(item);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);

export const DELETE = withUser(
  async (
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;
      const itemId = req.nextUrl.searchParams.get('itemId');
      if (!itemId) {
        return NextResponse.json(
          { error: 'itemId query param required' },
          { status: 400 },
        );
      }
      if (!(await deleteFeedbackItem(user.id, sessionId, itemId)))
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
