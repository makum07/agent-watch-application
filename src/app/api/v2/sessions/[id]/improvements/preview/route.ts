import { NextRequest, NextResponse } from 'next/server';
import { listFeedbackItems } from '@/features/feedback/server/feedback-items';
import { generateImprovementPrompt } from '@/features/feedback/server/improvement-prompt';
import { withUser } from '@/lib/auth/current-user';

export const GET = withUser(
  async (
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
    user,
  ) => {
    try {
      const { id: sessionId } = await params;
      const items = await listFeedbackItems(user.id, sessionId);

      if (items.length === 0) {
        return NextResponse.json(
          { error: 'No feedback items' },
          { status: 400 },
        );
      }

      return NextResponse.json({
        prompt: generateImprovementPrompt(sessionId, items),
      });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  },
);
