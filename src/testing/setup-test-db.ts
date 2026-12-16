import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Each test worker gets its own throwaway database, so tests never touch
// data/agentwatch.db and parallel workers never race on migrations.
// getDatabase() reads CLAUDE_DB_PATH on first use, after this runs.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-test-'));
process.env.CLAUDE_DB_PATH = path.join(dir, 'agentwatch.db');

// Point the default data source at an empty folder, so code that scans for
// sessions never reads the developer's real ~/.claude.
process.env.CLAUDE_HOME = path.join(dir, 'claude-home');
fs.mkdirSync(path.join(process.env.CLAUDE_HOME, 'projects'), {
  recursive: true,
});
