import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/db/database';
import { resolveSessionSource } from '@/lib/api/resolve-source';
import {
  createFeedbackItem,
  deleteFeedbackItem,
  listFeedbackItems,
  updateFeedbackItem,
} from '@/features/feedback/server/feedback-items';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const sourceId = await resolveSessionSource(req, sessionId);
    return NextResponse.json({
      items: listFeedbackItems(getDatabase(sourceId), sessionId),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const body = await req.json();

    if (!body.agentId || !body.category || !body.text?.trim()) {
      return NextResponse.json(
        { error: 'agentId, category and text are required' },
        { status: 400 },
      );
    }

    const sourceId = await resolveSessionSource(req, sessionId);
    const item = createFeedbackItem(getDatabase(sourceId), sessionId, body);
    return NextResponse.json(item, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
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
    const sourceId = await resolveSessionSource(req, sessionId);
    const item = updateFeedbackItem(
      getDatabase(sourceId),
      sessionId,
      itemId,
      body,
    );
    if (!item)
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(item);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const itemId = req.nextUrl.searchParams.get('itemId');
    if (!itemId) {
      return NextResponse.json(
        { error: 'itemId query param required' },
        { status: 400 },
      );
    }
    const sourceId = await resolveSessionSource(req, sessionId);
    deleteFeedbackItem(getDatabase(sourceId), sessionId, itemId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
