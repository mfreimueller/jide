import { config } from '../config.js';
import { getDb } from '../db/connection.js';
import type { SQLInstance } from '../db/sql.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Housekeeping, one step per kind of expired data. Add further cleanups here. */
export async function runMaintenance(db: SQLInstance, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - config().auditRetentionDays * DAY_MS);
  await db`DELETE FROM audit_log WHERE created_at < ${cutoff}`;
  await db`DELETE FROM teacher_sessions WHERE expires_at < ${now}`;
  await db`DELETE FROM login_tokens WHERE expires_at < ${new Date(now.getTime() - DAY_MS)}`;
}

/** Runs once now and then hourly. Errors are logged, never thrown. The timer does not keep the process alive. */
export function startMaintenance(): NodeJS.Timeout {
  const run = () => runMaintenance(getDb()).catch((err) => console.error('maintenance failed', err));
  void run();
  return setInterval(run, HOUR_MS).unref();
}
