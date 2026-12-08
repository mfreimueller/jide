import type { Context } from 'hono';
import { getDb } from '../db/connection.js';
import { clientIp, rateLimitKey } from './http.js';
import { hit } from './rate_limit.js';

export type AuditEvent =
  | 'teacher.link_requested'
  | 'teacher.login'
  | 'teacher.login_failed'
  | 'teacher.logout'
  | 'teacher.logout_all'
  | 'teacher.rate_limited'
  | 'student.rate_limited'
  | 'student.code_reset'
  | 'api_key.created'
  | 'api_key.revoked';

export type AuditActorType = 'teacher' | 'student' | 'api_key' | 'anonymous';

export interface AuditEntry {
  actorType: AuditActorType;
  actorId?: number | null;
  event: AuditEvent;
  /** Small, never secret: no tokens, codes, API keys, passwords or link URLs. */
  detail?: Record<string, unknown>;
}

const THROTTLE_MS = 60_000;

/**
 * For the rate-limit events: a client that keeps hammering past the limit would otherwise grow the table
 * without bound. Writes at most one row per (event, limiter, client IP) per minute (in memory, per process).
 */
export async function auditThrottled(c: Context, entry: AuditEntry): Promise<void> {
  const limiter = typeof entry.detail?.limiter === 'string' ? entry.detail.limiter : '';
  if (!hit(`audit:${entry.event}:${limiter}:${rateLimitKey(c)}`, 1, THROTTLE_MS)) return;
  await audit(c, entry);
}

/** Writes one audit row. Never throws: a failing audit log must not fail the request. */
export async function audit(c: Context | null, entry: AuditEntry): Promise<void> {
  try {
    await getDb()`
      INSERT INTO audit_log (created_at, actor_type, actor_id, event, ip, detail)
      VALUES (${new Date()}, ${entry.actorType}, ${entry.actorId ?? null}, ${entry.event},
              ${c ? clientIp(c) : null}, ${entry.detail ? JSON.stringify(entry.detail) : null})
    `;
  } catch (err) {
    console.error(`audit log write failed (${entry.event})`, err);
  }
}
