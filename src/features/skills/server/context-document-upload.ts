import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  extractContextFileText,
  FileExtractionError,
  isImageMimeType,
  MAX_CONTEXT_FILE_SIZE,
} from './file-extraction';

// Skill and project documents are uploaded the same way: checked, text extracted,
// and written under data/ for the analysis agent to read.

/** An upload the user can fix (no file, too large, unsupported type); routes answer 400. */
export class ContextUploadError extends Error {}

export type SavedContextDocument = {
  filename: string;
  mimeType: string;
  fileSize: number;
  rawPath: string;
  textPath: string;
  extractedText: string;
};

/** Validates the form's `file`, extracts its text and saves both under `dir`. */
export async function saveContextDocument(
  file: FormDataEntryValue | null,
  dir: string,
): Promise<SavedContextDocument> {
  if (!(file instanceof File)) {
    throw new ContextUploadError('No file provided');
  }
  if (file.size > MAX_CONTEXT_FILE_SIZE) {
    throw new ContextUploadError(
      `File is too large (max ${Math.round(MAX_CONTEXT_FILE_SIZE / (1024 * 1024))}MB)`,
    );
  }

  const filename = path.basename(file.name);
  const buffer = Buffer.from(await file.arrayBuffer());

  let extracted: { text: string; mimeType: string };
  try {
    extracted = await extractContextFileText(filename, buffer);
  } catch (err) {
    if (err instanceof FileExtractionError) {
      throw new ContextUploadError(err.message);
    }
    throw err;
  }

  fs.mkdirSync(dir, { recursive: true });
  const id = crypto.randomUUID();
  const rawPath = path.join(dir, `${id}-${filename}`);
  fs.writeFileSync(rawPath, buffer);

  // For images there's no extracted text worth sidecaring — the raw file
  // itself is what the spawned analysis agent should view (it can read
  // images directly), so `textPath` points straight at `rawPath`. For
  // everything else, a plain-text file is written unconditionally (not
  // just for large files) so the agent always has something to Read —
  // generateAnalysisPrompt decides per-run whether to inline the text or
  // point at this path instead.
  const textPath = isImageMimeType(extracted.mimeType)
    ? rawPath
    : path.join(dir, `${id}.extracted.md`);
  if (textPath !== rawPath) {
    fs.writeFileSync(textPath, extracted.text, 'utf8');
  }

  return {
    filename,
    mimeType: extracted.mimeType,
    fileSize: buffer.length,
    rawPath,
    textPath,
    extractedText: extracted.text,
  };
}

/** The base directory for a source's uploaded documents of one kind. */
export function contextDocumentsDir(
  kind: 'skill-attachments' | 'project-attachments',
  sourceId: string | undefined,
  key: string,
): string {
  return path.join(process.cwd(), 'data', kind, sourceId ?? 'default', key);
}

/** What the viewer shows: an image as a data URL, anything else as its extracted text. */
export async function toViewedDocument(
  file: { filename: string; mimeType: string; extractedText: string },
  readRaw: () => Promise<Buffer | null>,
): Promise<
  | { filename: string; extractedText: string }
  | { filename: string; mimeType: string; dataUrl: string }
  | null
> {
  if (!isImageMimeType(file.mimeType)) {
    return { filename: file.filename, extractedText: file.extractedText };
  }
  const buffer = await readRaw();
  if (!buffer) return null;
  return {
    filename: file.filename,
    mimeType: file.mimeType,
    dataUrl: `data:${file.mimeType};base64,${buffer.toString('base64')}`,
  };
}
