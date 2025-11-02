import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LOCK_PATH = path.join(DATA_DIR, 'app.lock');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function isProcessAlive(pid: number): boolean {
  try {
    // Signal 0 just tests for existence/permissions
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function ensureSingleInstance(): void {
  ensureDir();
  try {
    if (fs.existsSync(LOCK_PATH)) {
      const raw = fs.readFileSync(LOCK_PATH, 'utf8');
      const existing = JSON.parse(raw) as { pid: number; startedAt: string };
      if (existing?.pid && isProcessAlive(existing.pid)) {
        // Another instance is running – exit gracefully
        // eslint-disable-next-line no-console
        console.error(`Another PlayPal instance is already running (pid=${existing.pid}). Exiting.`);
        process.exit(0);
      }
    }
  } catch {
    // ignore and overwrite the lock file
  }

  const content = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }, null, 2);
  fs.writeFileSync(LOCK_PATH, content, 'utf8');

  const cleanup = () => {
    try { fs.existsSync(LOCK_PATH) && fs.unlinkSync(LOCK_PATH); } catch { /* noop */ }
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', () => {
    try { fs.existsSync(LOCK_PATH) && fs.unlinkSync(LOCK_PATH); } catch { /* noop */ }
  });
}


