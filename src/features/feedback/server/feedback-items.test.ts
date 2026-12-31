import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { feedbackItems } from '@/lib/db/schema/feedback';
import {
  fixtureOwner,
  insertSession,
  resetSessions,
} from '@/testing/session-fixtures';
import { createTestUser } from '@/testing/users';
import {
  createFeedbackItem,
  deleteFeedbackItem,
  listFeedbackItems,
  updateFeedbackItem,
  type NewFeedbackItem,
} from './feedback-items';

let me: string;
beforeEach(async () => {
  await getDb().delete(feedbackItems);
  await resetSessions();
  me = await fixtureOwner();
  await insertSession('s1');
  await insertSession('s2');
});

async function create(sessionId: string, input: NewFeedbackItem) {
  const item = await createFeedbackItem(me, sessionId, input);
  if (!item) throw new Error(`Session ${sessionId} is not the user's`);
  return item;
}

const note = {
  agentId: 'a1',
  category: 'missing_context',
  text: '  Read the spec first  ',
};

describe('feedback items', () => {
  it('creates items with trimmed text and lists them oldest first', async () => {
    const first = await create('s1', note);
    await new Promise((r) => setTimeout(r, 2));
    const second = await create('s1', { ...note, text: 'Second' });
    await create('s2', note);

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
    expect((await listFeedbackItems(me, 's1')).map((i) => i.id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it('strips NUL characters, which Postgres rejects', async () => {
    const item = await create('s1', {
      ...note,
      text: 'copied\u0000 from a finding',
    });
    expect(item.text).toBe('copied from a finding');

    const updated = await updateFeedbackItem(me, 's1', item.id, {
      text: 'again\u0000',
    });
    expect(updated?.text).toBe('again');
  });

  it('updates text and category, but not through another session', async () => {
    const item = await create('s1', note);

    expect(
      await updateFeedbackItem(me, 's1', item.id, { category: 'other' }),
    ).toMatchObject({ category: 'other', text: 'Read the spec first' });
    expect(
      await updateFeedbackItem(me, 's2', item.id, { text: 'hijack' }),
    ).toBeNull();
    expect((await listFeedbackItems(me, 's1'))[0].text).toBe(
      'Read the spec first',
    );
  });

  it('returns the item unchanged when there is nothing to update', async () => {
    const item = await create('s1', note);
    expect(await updateFeedbackItem(me, 's1', item.id, { text: '  ' })).toEqual(
      item,
    );
    expect(await updateFeedbackItem(me, 's1', 'missing', {})).toBeNull();
  });

  it('deletes only within the session', async () => {
    const item = await create('s1', note);
    expect(await deleteFeedbackItem(me, 's2', item.id)).toBe(false);
    expect(await listFeedbackItems(me, 's1')).toHaveLength(1);
    expect(await deleteFeedbackItem(me, 's1', item.id)).toBe(true);
    expect(await listFeedbackItems(me, 's1')).toEqual([]);
  });
});

describe("another user's feedback", () => {
  it('cannot be listed, changed or deleted, and their session takes none', async () => {
    const item = await create('s1', note);
    const other = await createTestUser();

    expect(await listFeedbackItems(other, 's1')).toEqual([]);
    expect(
      await updateFeedbackItem(other, 's1', item.id, { text: 'hijack' }),
    ).toBeNull();
    expect(await deleteFeedbackItem(other, 's1', item.id)).toBe(false);
    expect(await createFeedbackItem(other, 's1', note)).toBeNull();
    expect(await listFeedbackItems(me, 's1')).toEqual([item]);
  });
});
