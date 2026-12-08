import type { Context, Next } from 'hono';
import { getDb } from '../db/connection.js';
import { SESSION_MS } from '../auth/core.js';
import { AppError } from '../errors.js';
import { hashToken } from '../lib/hash.js';
import type { Teacher } from '../lib/teachers.js';

export interface TeacherVariables {
  teacher: Teacher;
  sessionToken: string;
  sessionExpiresAt: Date;
}

/** A session is pushed forward at most this often, so a busy client does not write on every request. */
const EXTEND_INTERVAL_MS = 60_000;

export function bearerToken(c: Context): string | null {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice(7) || null;
}

export async function teacherAuth(c: Context, next: Next) {
  const token = bearerToken(c);
  if (!token) throw new AppError(401, 'UNAUTHORIZED', 'Please sign in.');

  const db = getDb();
  const hash = hashToken(token);
  const now = new Date();
  const rows = await db<(Teacher & { expiresAt: Date })[]>`
    SELECT t.id, t.email, t.display_name AS displayName, s.expires_at AS expiresAt
    FROM teacher_sessions s JOIN teachers t ON t.id = s.teacher_id
    WHERE s.token_hash = ${hash} AND s.expires_at > ${now}
  `;
  const row = rows[0];
  if (!row) throw new AppError(401, 'UNAUTHORIZED', 'Your session has expired. Please sign in again.');
  const { expiresAt, ...teacher } = row;

  // Sliding session: valid until SESSION_MS after the last use.
  const extended = new Date(now.getTime() + SESSION_MS);
  let sessionExpiresAt = new Date(expiresAt);
  if (sessionExpiresAt.getTime() < extended.getTime() - EXTEND_INTERVAL_MS) {
    await db`
      UPDATE teacher_sessions SET expires_at = ${extended}
      WHERE token_hash = ${hash} AND expires_at < ${new Date(extended.getTime() - EXTEND_INTERVAL_MS)}
    `;
    sessionExpiresAt = extended;
  }

  c.set('teacher', teacher);
  c.set('sessionToken', token);
  c.set('sessionExpiresAt', sessionExpiresAt);
  await next();
}
