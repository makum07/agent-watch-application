import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { readLocalSettings, updateLocalSettings } from './local-settings';

// setup-test-db.ts points AGENTWATCH_DATA_DIR at a temporary folder.
const file = path.join(process.env.AGENTWATCH_DATA_DIR!, 'local-settings.json');

beforeEach(() => {
  fs.rmSync(file, { force: true });
});

describe('local settings', () => {
  it('has no custom sources before anything is saved', () => {
    expect(readLocalSettings()).toEqual({ customSources: [] });
  });

  it('saves to a file in the data folder and reads it back', () => {
    const source = { id: 'wsl', label: 'WSL', path: '//wsl.localhost/Ubuntu' };
    updateLocalSettings({ customSources: [source] });

    expect(readLocalSettings().customSources).toEqual([source]);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({
      customSources: [source],
    });
  });
});
