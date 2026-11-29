// Gives each end-to-end run an empty database, so tests start from the fixture sessions only.
import fs from 'node:fs';
import path from 'node:path';

fs.rmSync(path.resolve('e2e/.tmp'), { recursive: true, force: true });
fs.mkdirSync(path.resolve('e2e/.tmp'), { recursive: true });
