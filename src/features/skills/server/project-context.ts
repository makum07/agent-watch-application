import crypto from 'crypto';
import fs from 'fs';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { projectContextFiles } from '@/lib/db/schema/skills';
import { sourceIdFor } from '@/lib/db/source-id';
import { stripNul } from '@/lib/db/write-helpers';
import type { ProjectContextFile } from '@/types/skills';

// Context documents shared by every skill in a project, listed per data
// source. The files stay on disk under data/; only their rows are in the
// database. Each document is its uploader's (ADR-0009).

/** The condition "this document is `userId`'s". */
function ownFile(userId: string, fileId: string) {
  return and(
    eq(projectContextFiles.id, fileId),
    eq(projectContextFiles.userId, userId),
  );
}

// Deterministic, filesystem-safe slug for a project string — project names
// can contain slashes/spaces (e.g. "Zeroni Product/ZER-app"), which would
// otherwise be misread as directory separators when used in a disk path.
export function computeProjectSlug(project: string): string {
  return crypto.createHash('sha256').update(project).digest('hex').slice(0, 16);
}

function mapProjectContextFileRow(
  row: typeof projectContextFiles.$inferSelect,
): ProjectContextFile {
  return {
    id: row.id,
    project: row.project,
    filename: row.filename,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    textPath: row.textPath ?? null,
    extractedText: row.extractedText,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listProjectContextFiles(
  userId: string,
  project: string,
  sourceId?: string,
): Promise<ProjectContextFile[]> {
  const rows = await getDb()
    .select()
    .from(projectContextFiles)
    .where(
      and(
        eq(projectContextFiles.userId, userId),
        eq(projectContextFiles.sourceId, sourceIdFor(sourceId)),
        eq(projectContextFiles.project, project),
      ),
    )
    .orderBy(desc(projectContextFiles.createdAt));
  return rows.map(mapProjectContextFileRow);
}

export async function getProjectContextFile(
  userId: string,
  fileId: string,
): Promise<ProjectContextFile | null> {
  const [row] = await getDb()
    .select()
    .from(projectContextFiles)
    .where(ownFile(userId, fileId));
  return row ? mapProjectContextFileRow(row) : null;
}

// For image context files, "viewing" the file means previewing the raw
// bytes, not the extracted-text placeholder (see extractContextFileText).
export async function getProjectContextFileRawBuffer(
  userId: string,
  fileId: string,
): Promise<Buffer | null> {
  const [row] = await getDb()
    .select({ rawPath: projectContextFiles.rawPath })
    .from(projectContextFiles)
    .where(ownFile(userId, fileId));
  if (!row) return null;
  try {
    return fs.readFileSync(row.rawPath);
  } catch {
    return null;
  }
}

export async function createProjectContextFile(
  userId: string,
  project: string,
  filename: string,
  mimeType: string,
  fileSize: number,
  rawPath: string,
  textPath: string,
  extractedText: string,
  sourceId?: string,
): Promise<ProjectContextFile> {
  const [row] = await getDb()
    .insert(projectContextFiles)
    .values({
      id: crypto.randomUUID(),
      userId,
      sourceId: sourceIdFor(sourceId),
      project,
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
  return mapProjectContextFileRow(row);
}

/** Returns false when the user has no document with this id. */
export async function deleteProjectContextFile(
  userId: string,
  fileId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(projectContextFiles)
    .where(ownFile(userId, fileId))
    .returning({
      rawPath: projectContextFiles.rawPath,
      textPath: projectContextFiles.textPath,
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
