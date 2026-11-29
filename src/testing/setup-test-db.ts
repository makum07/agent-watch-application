import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Each test worker gets its own throwaway database, so tests never touch
// data/agentwatch.db and parallel workers never race on migrations.
// getDatabase() reads CLAUDE_DB_PATH on first use, after this runs.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentwatch-test-'));
process.env.CLAUDE_DB_PATH = path.join(dir, 'agentwatch.db');
