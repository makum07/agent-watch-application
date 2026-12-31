import fs from 'node:fs';
import path from 'node:path';
import { env } from '@/config/env';

// Settings that describe this machine rather than the user, such as the
// folders its data sources live in. They stay in a file on the machine:
// the database is shared by every laptop, and one laptop's folders mean
// nothing on another.

export interface LocalSourceEntry {
  id: string;
  label: string;
  path: string;
}

interface LocalSettings {
  customSources: LocalSourceEntry[];
  /**
   * The user last signed in on this machine (ADR-0008). Work the server does
   * with no request, such as the threshold monitor, runs as this user.
   */
  localUserId?: string;
}

const DEFAULTS: LocalSettings = { customSources: [] };

function settingsFile(): string {
  const dir = env.AGENTWATCH_DATA_DIR ?? path.join(process.cwd(), 'data');
  return path.join(dir, 'local-settings.json');
}

export function readLocalSettings(): LocalSettings {
  let text: string;
  try {
    text = fs.readFileSync(settingsFile(), 'utf8');
  } catch (error) {
    // No file yet means nothing has been changed on this machine.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return structuredClone(DEFAULTS);
    }
    throw error;
  }
  return { ...structuredClone(DEFAULTS), ...(JSON.parse(text) as object) };
}

export function updateLocalSettings(change: Partial<LocalSettings>): void {
  const file = settingsFile();
  const next = { ...readLocalSettings(), ...change };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Write a temporary file and rename it, so a crash never leaves half a file.
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`);
  fs.renameSync(temp, file);
}
