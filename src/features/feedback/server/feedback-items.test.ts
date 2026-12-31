import { beforeEach, describe, expect, it } from 'vitest';
import { getDatabase } from '@/lib/db/database';
import { insertSession, resetSessions } from '@/testing/session-fixtures';
import {
  createFeedbackItem,
  deleteFeedbackItem,
  listFeedbackItems,
  updateFeedbackItem,
} from './feedback-items';

beforeEach(async () => {
  getDatabase().prepare('DELETE FROM feedback_items').run();
  await resetSessions();
  await insertSession('s1');
  await insertSession('s2');
});

const note = {
  agentId: 'a1',
  category: 'missing_context',
  text: '  Read the spec first  ',
};

describe('feedback items', () => {
  it('creates items with trimmed text and lists them oldest first', async () => {
    const first = createFeedbackItem(getDatabase(), 's1', note);
    await new Promise((r) => setTimeout(r, 2));
    const second = createFeedbackItem(getDatabase(), 's1', {
      ...note,
      text: 'Second',
    });
    createFeedbackItem(getDatabase(), 's2', note);

    expect(first).toMatchObject({
      sessionId: 's1',
      agentId: 'a1',
      text: 'Read the spec first',
      agentName: null,
    });
    expect(listFeedbackItems(getDatabase(), 's1').map((i) => i.id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it('updates text and category, but not through another session', () => {
    const item = createFeedbackItem(getDatabase(), 's1', note);

    expect(
      updateFeedbackItem(getDatabase(), 's1', item.id, { category: 'other' }),
    ).toMatchObject({ category: 'other', text: 'Read the spec first' });
    expect(
      updateFeedbackItem(getDatabase(), 's2', item.id, { text: 'hijack' }),
    ).toBeNull();
    expect(listFeedbackItems(getDatabase(), 's1')[0].text).toBe(
      'Read the spec first',
    );
  });

  it('deletes only within the session', () => {
    const item = createFeedbackItem(getDatabase(), 's1', note);
    deleteFeedbackItem(getDatabase(), 's2', item.id);
    expect(listFeedbackItems(getDatabase(), 's1')).toHaveLength(1);
    deleteFeedbackItem(getDatabase(), 's1', item.id);
    expect(listFeedbackItems(getDatabase(), 's1')).toEqual([]);
  });
});
