import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addCustomSource, removeCustomSource } from '@/lib/sources';
import { toSourceStatuses } from './source-status';

const existing = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-source-'));
afterAll(() => fs.rmSync(existing, { recursive: true, force: true }));

describe('toSourceStatuses', () => {
  it('reports whether each source folder exists', () => {
    const [found, missing] = toSourceStatuses([
      { id: 'here', label: 'Here', path: existing },
      { id: 'gone', label: 'Gone', path: path.join(existing, 'missing') },
    ]);
    expect(found).toMatchObject({
      id: 'here',
      label: 'Here',
      path: existing,
      available: true,
    });
    expect(missing.available).toBe(false);
  });

  it('marks only user-added sources as removable', () => {
    const added = addCustomSource('Test WSL', existing).find(
      (s) => s.label === 'Test WSL',
    )!;
    const [base, custom] = toSourceStatuses([
      { id: 'default', label: 'Default', path: existing },
      added,
    ]);
    expect(base.removable).toBe(false);
    expect(custom.removable).toBe(true);
    removeCustomSource(added.id);
  });
});
