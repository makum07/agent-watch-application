import crypto from 'crypto';
import fs from 'fs';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { skillContextFiles } from '@/lib/db/schema/skills';
import { stripNul } from '@/lib/db/write-helpers';
import type { SkillContextFile } from '@/types/skills';
import { isSkillVisible } from './skill-visibility';

// Stores the documents attached to one skill (project-wide ones are in
// project-context.ts). The files stay on disk under data/; only their rows
// are in the database. Each document is its uploader's (ADR-0009).

/** The condition "this document is `userId`'s". */
function ownFile(userId: string, fileId: string) {
  return and(
    eq(skillContextFiles.id, fileId),
    eq(skillContextFiles.userId, userId),
  );
}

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
  userId: string,
  skillId: string,
): Promise<SkillContextFile[]> {
  const rows = await getDb()
    .select()
    .from(skillContextFiles)
    .where(
      and(
        eq(skillContextFiles.skillId, skillId),
        eq(skillContextFiles.userId, userId),
      ),
    )
    .orderBy(desc(skillContextFiles.createdAt));
  return rows.map(mapContextFileRow);
}

export async function getContextFile(
  userId: string,
  fileId: string,
): Promise<SkillContextFile | null> {
  const [row] = await getDb()
    .select()
    .from(skillContextFiles)
    .where(ownFile(userId, fileId));
  return row ? mapContextFileRow(row) : null;
}

// For image context files, "viewing" the file means previewing the raw
// bytes, not the extracted-text placeholder (see extractContextFileText).
export async function getContextFileRawBuffer(
  userId: string,
  fileId: string,
): Promise<Buffer | null> {
  const [row] = await getDb()
    .select({ rawPath: skillContextFiles.rawPath })
    .from(skillContextFiles)
    .where(ownFile(userId, fileId));
  if (!row) return null;
  try {
    return fs.readFileSync(row.rawPath);
  } catch {
    return null;
  }
}

/** Returns null when `userId` cannot see the skill. */
export async function createContextFile(
  userId: string,
  skillId: string,
  filename: string,
  mimeType: string,
  fileSize: number,
  rawPath: string,
  textPath: string,
  extractedText: string,
): Promise<SkillContextFile | null> {
  if (!(await isSkillVisible(userId, skillId))) return null;
  const [row] = await getDb()
    .insert(skillContextFiles)
    .values({
      id: crypto.randomUUID(),
      userId,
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

/** Returns false when the user has no document with this id. */
export async function deleteContextFile(
  userId: string,
  fileId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(skillContextFiles)
    .where(ownFile(userId, fileId))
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
  return deleted.length > 0;
}
