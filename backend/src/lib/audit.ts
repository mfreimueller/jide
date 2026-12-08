import type { Context } from 'hono';
import { getDb } from '../db/connection.js';
import { clientIp } from './http.js';

export type AuditEvent =
  | 'teacher.link_requested'
  | 'teacher.login'
  | 'teacher.login_failed'
  | 'teacher.logout'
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
