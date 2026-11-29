import { randomUUID } from 'crypto';
import type Database from 'better-sqlite3';
import type { FeedbackCategory, FeedbackItem } from '@/types/feedback';

interface DbFeedbackItem {
  id: string;
  session_id: string;
  agent_id: string;
  message_id: string | null;
  artifact_id: string | null;
  category: string;
  text: string;
  agent_name: string | null;
  created_at: number;
}

function mapItem(row: DbFeedbackItem): FeedbackItem {
  return {
    id: row.id,
    sessionId: row.session_id,
    agentId: row.agent_id,
    messageId: row.message_id,
    artifactId: row.artifact_id,
    category: row.category as FeedbackCategory,
    text: row.text,
    agentName: row.agent_name,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/** A session's feedback items, oldest first. */
export function listFeedbackItems(
  db: Database.Database,
  sessionId: string,
): FeedbackItem[] {
  const rows = db
    .prepare(
      `SELECT * FROM feedback_items WHERE session_id = ? ORDER BY created_at ASC`,
    )
    .all(sessionId) as DbFeedbackItem[];
  return rows.map(mapItem);
}

export type NewFeedbackItem = {
  agentId: string;
  category: string;
  text: string;
  agentName?: string | null;
  messageId?: string | null;
  artifactId?: string | null;
};

export function createFeedbackItem(
  db: Database.Database,
  sessionId: string,
  input: NewFeedbackItem,
): FeedbackItem {
  const id = randomUUID();
  db.prepare(
    `
      INSERT INTO feedback_items (id, session_id, agent_id, message_id, artifact_id, category, text, agent_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
  ).run(
    id,
    sessionId,
    input.agentId,
    input.messageId ?? null,
    input.artifactId ?? null,
    input.category,
    input.text.trim(),
    input.agentName ?? null,
    Date.now(),
  );
  const row = db
    .prepare(`SELECT * FROM feedback_items WHERE id = ?`)
    .get(id) as DbFeedbackItem;
  return mapItem(row);
}

/** Updates the given fields; returns null when the session has no item with this id. */
export function updateFeedbackItem(
  db: Database.Database,
  sessionId: string,
  itemId: string,
  updates: { text?: string; category?: string },
): FeedbackItem | null {
  const fields: string[] = [];
  const values: unknown[] = [];
  if (updates.text?.trim()) {
    fields.push('text = ?');
    values.push(updates.text.trim());
  }
  if (updates.category) {
    fields.push('category = ?');
    values.push(updates.category);
  }
  if (fields.length > 0) {
    db.prepare(
      `UPDATE feedback_items SET ${fields.join(', ')} WHERE id = ? AND session_id = ?`,
    ).run(...values, itemId, sessionId);
  }
  const row = db
    .prepare(`SELECT * FROM feedback_items WHERE id = ? AND session_id = ?`)
    .get(itemId, sessionId) as DbFeedbackItem | undefined;
  return row ? mapItem(row) : null;
}

export function deleteFeedbackItem(
  db: Database.Database,
  sessionId: string,
  itemId: string,
) {
  db.prepare(`DELETE FROM feedback_items WHERE id = ? AND session_id = ?`).run(
    itemId,
    sessionId,
  );
}
