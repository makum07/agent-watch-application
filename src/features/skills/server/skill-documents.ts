import crypto from 'crypto';
import fs from 'fs';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { skillContextFiles } from '@/lib/db/schema/skills';
import { stripNul } from '@/lib/db/write-helpers';
import type { SkillContextFile } from '@/types/skills';

// Stores the documents attached to one skill (project-wide ones are in
// project-context.ts). The files stay on disk under data/; only their rows
// are in the database.

function mapContextFileRow(
  row: typeof skillContextFiles.$inferSelect,
): SkillContextFile {
  return {
    id: row.id,
    skillId: row.skillId,
    filename: row.filename,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    textPath: row.textPath ?? null,
    extractedText: row.extractedText,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listContextFiles(
  skillId: string,
): Promise<SkillContextFile[]> {
  const rows = await getDb()
    .select()
    .from(skillContextFiles)
    .where(eq(skillContextFiles.skillId, skillId))
    .orderBy(desc(skillContextFiles.createdAt));
  return rows.map(mapContextFileRow);
}

export async function getContextFile(
  fileId: string,
): Promise<SkillContextFile | null> {
  const [row] = await getDb()
    .select()
    .from(skillContextFiles)
    .where(eq(skillContextFiles.id, fileId));
  return row ? mapContextFileRow(row) : null;
}

// For image context files, "viewing" the file means previewing the raw
// bytes, not the extracted-text placeholder (see extractContextFileText).
export async function getContextFileRawBuffer(
  fileId: string,
): Promise<Buffer | null> {
  const [row] = await getDb()
    .select({ rawPath: skillContextFiles.rawPath })
    .from(skillContextFiles)
    .where(eq(skillContextFiles.id, fileId));
  if (!row) return null;
  try {
    return fs.readFileSync(row.rawPath);
  } catch {
    return null;
  }
}

export async function createContextFile(
  skillId: string,
  filename: string,
  mimeType: string,
  fileSize: number,
  rawPath: string,
  textPath: string,
  extractedText: string,
): Promise<SkillContextFile> {
  const [row] = await getDb()
    .insert(skillContextFiles)
    .values({
      id: crypto.randomUUID(),
      skillId,
      filename: stripNul(filename),
      mimeType,
      fileSize,
      rawPath,
      textPath,
      // Text extracted from an uploaded document may contain NUL characters.
      extractedText: stripNul(extractedText),
      createdAt: Date.now(),
    })
    .returning();
  return mapContextFileRow(row);
}

export async function deleteContextFile(fileId: string): Promise<void> {
  const deleted = await getDb()
    .delete(skillContextFiles)
    .where(eq(skillContextFiles.id, fileId))
    .returning({
      rawPath: skillContextFiles.rawPath,
      textPath: skillContextFiles.textPath,
    });
  for (const row of deleted) {
    for (const p of [row.rawPath, row.textPath]) {
      if (!p) continue;
      try {
        fs.unlinkSync(p);
      } catch {
        /* file already gone — not fatal */
      }
    }
  }
}
