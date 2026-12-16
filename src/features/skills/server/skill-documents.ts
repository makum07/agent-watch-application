import crypto from 'crypto';
import fs from 'fs';
import { getDatabase } from '@/lib/db/database';
import type { SkillContextFile } from '@/types/skills';

// Stores the documents attached to one skill (project-wide ones are in project-context.ts).

function mapContextFileRow(row: Record<string, unknown>): SkillContextFile {
  return {
    id: row.id as string,
    skillId: row.skill_id as string,
    filename: row.filename as string,
    mimeType: row.mime_type as string,
    fileSize: row.file_size as number,
    textPath: (row.text_path as string) ?? null,
    extractedText: row.extracted_text as string,
    createdAt: new Date(row.created_at as number).toISOString(),
  };
}

export function listContextFiles(
  skillId: string,
  sourceId?: string,
): SkillContextFile[] {
  const db = getDatabase(sourceId);
  const rows = db
    .prepare(
      'SELECT * FROM skill_context_files WHERE skill_id = ? ORDER BY created_at DESC',
    )
    .all(skillId) as Array<Record<string, unknown>>;
  return rows.map(mapContextFileRow);
}

export function getContextFile(
  fileId: string,
  sourceId?: string,
): SkillContextFile | null {
  const db = getDatabase(sourceId);
  const row = db
    .prepare('SELECT * FROM skill_context_files WHERE id = ?')
    .get(fileId) as Record<string, unknown> | undefined;
  return row ? mapContextFileRow(row) : null;
}

// For image context files, "viewing" the file means previewing the raw
// bytes, not the extracted-text placeholder (see extractContextFileText).
export function getContextFileRawBuffer(
  fileId: string,
  sourceId?: string,
): Buffer | null {
  const db = getDatabase(sourceId);
  const row = db
    .prepare('SELECT raw_path FROM skill_context_files WHERE id = ?')
    .get(fileId) as { raw_path: string } | undefined;
  if (!row) return null;
  try {
    return fs.readFileSync(row.raw_path);
  } catch {
    return null;
  }
}

export function createContextFile(
  skillId: string,
  filename: string,
  mimeType: string,
  fileSize: number,
  rawPath: string,
  textPath: string,
  extractedText: string,
  sourceId?: string,
): SkillContextFile {
  const db = getDatabase(sourceId);
  const id = crypto.randomUUID();
  const now = Date.now();

  db.prepare(
    `
    INSERT INTO skill_context_files (id, skill_id, filename, mime_type, file_size, raw_path, text_path, extracted_text, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    id,
    skillId,
    filename,
    mimeType,
    fileSize,
    rawPath,
    textPath,
    extractedText,
    now,
  );

  return {
    id,
    skillId,
    filename,
    mimeType,
    fileSize,
    textPath,
    extractedText,
    createdAt: new Date(now).toISOString(),
  };
}

export function deleteContextFile(fileId: string, sourceId?: string): void {
  const db = getDatabase(sourceId);
  const row = db
    .prepare('SELECT raw_path, text_path FROM skill_context_files WHERE id = ?')
    .get(fileId) as { raw_path: string; text_path: string | null } | undefined;
  db.prepare('DELETE FROM skill_context_files WHERE id = ?').run(fileId);
  if (row) {
    for (const p of [row.raw_path, row.text_path]) {
      if (!p) continue;
      try {
        fs.unlinkSync(p);
      } catch {
        /* file already gone — not fatal */
      }
    }
  }
}
