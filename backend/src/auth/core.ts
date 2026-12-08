import { getDb } from '../db/connection.js';
import type { SQLInstance } from '../db/sql.js';
import { AppError } from '../errors.js';
import { audit } from '../lib/audit.js';
import { hashToken } from '../lib/hash.js';
import { generateToken } from '../lib/token.js';
import type { Teacher } from '../lib/teachers.js';
import type { LoginCore } from './provider.js';

export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export function noAccountError(): AppError {
  return new AppError(
    401,
    'NO_ACCOUNT',
    'Für diese Anmeldung gibt es kein J;DE-Konto. Bitte wende dich an die Administratorin oder den Administrator.'
  );
}

// The core handed to one provider: it only accepts identities of that provider.
export function createLoginCore(providerId: string, db: () => SQLInstance = getDb): LoginCore {
  return {
    async completeLogin(identity, c) {
      if (identity.provider !== providerId) {
        throw new Error(`login provider "${providerId}" tried to sign in an identity of provider "${identity.provider}"`);
      }
      const rows = await db()<Teacher[]>`
        SELECT t.id, t.email, t.display_name AS displayName
        FROM teacher_identities i JOIN teachers t ON t.id = i.teacher_id
        WHERE i.provider = ${identity.provider} AND i.subject = ${identity.subject}
      `;
      const teacher = rows[0];
      if (!teacher) {
        await audit(c ?? null, { actorType: 'anonymous', event: 'teacher.login_failed', detail: { provider: providerId, reason: 'no_account' } });
        throw noAccountError();
      }
      const session = await createSession(db(), teacher.id);
      await audit(c ?? null, { actorType: 'teacher', actorId: teacher.id, event: 'teacher.login', detail: { provider: providerId } });
      return { ...session, teacher: { id: teacher.id, email: teacher.email, displayName: teacher.displayName } };
    },
  };
}

export async function createSession(db: SQLInstance, teacherId: number) {
  const token = generateToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MS);
  await db`
    INSERT INTO teacher_sessions (teacher_id, token_hash, expires_at, created_at)
    VALUES (${teacherId}, ${hashToken(token)}, ${expiresAt}, ${now})
  `;
  return { token, expiresAt };
}

export async function deleteSession(db: SQLInstance, token: string): Promise<void> {
  await db`DELETE FROM teacher_sessions WHERE token_hash = ${hashToken(token)}`;
}

export async function deleteAllSessions(db: SQLInstance, teacherId: number): Promise<void> {
  await db`DELETE FROM teacher_sessions WHERE teacher_id = ${teacherId}`;
}
