import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { feedbackItems } from '@/lib/db/schema/feedback';
import {
  createFeedbackItem,
  deleteFeedbackItem,
  listFeedbackItems,
  updateFeedbackItem,
} from './feedback-items';

beforeEach(async () => {
  await getDb().delete(feedbackItems);
});

const note = {
  agentId: 'a1',
  category: 'missing_context',
  text: '  Read the spec first  ',
};

describe('feedback items', () => {
  it('creates items with trimmed text and lists them oldest first', async () => {
    const first = await createFeedbackItem('s1', note);
    await new Promise((r) => setTimeout(r, 2));
    const second = await createFeedbackItem('s1', { ...note, text: 'Second' });
    await createFeedbackItem('s2', note);

    expect(first).toEqual({
      id: expect.any(String),
      sessionId: 's1',
      agentId: 'a1',
      messageId: null,
      artifactId: null,
      category: 'missing_context',
      text: 'Read the spec first',
      agentName: null,
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    });
    expect((await listFeedbackItems('s1')).map((i) => i.id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it('strips NUL characters, which Postgres rejects', async () => {
    const item = await createFeedbackItem('s1', {
      ...note,
      text: 'copied\u0000 from a finding',
    });
    expect(item.text).toBe('copied from a finding');

    const updated = await updateFeedbackItem('s1', item.id, {
      text: 'again\u0000',
    });
    expect(updated?.text).toBe('again');
  });

  it('updates text and category, but not through another session', async () => {
    const item = await createFeedbackItem('s1', note);

    expect(
      await updateFeedbackItem('s1', item.id, { category: 'other' }),
    ).toMatchObject({ category: 'other', text: 'Read the spec first' });
    expect(
      await updateFeedbackItem('s2', item.id, { text: 'hijack' }),
    ).toBeNull();
    expect((await listFeedbackItems('s1'))[0].text).toBe('Read the spec first');
  });

  it('returns the item unchanged when there is nothing to update', async () => {
    const item = await createFeedbackItem('s1', note);
    expect(await updateFeedbackItem('s1', item.id, { text: '  ' })).toEqual(
      item,
    );
    expect(await updateFeedbackItem('s1', 'missing', {})).toBeNull();
  });

  it('deletes only within the session', async () => {
    const item = await createFeedbackItem('s1', note);
    await deleteFeedbackItem('s2', item.id);
    expect(await listFeedbackItems('s1')).toHaveLength(1);
    await deleteFeedbackItem('s1', item.id);
    expect(await listFeedbackItems('s1')).toEqual([]);
  });
});
