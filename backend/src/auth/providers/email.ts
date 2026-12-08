import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../../db/connection.js';
import type { SQLInstance } from '../../db/sql.js';
import { AppError } from '../../errors.js';
import { config } from '../../config.js';
import { audit, auditThrottled } from '../../lib/audit.js';
import { hashToken } from '../../lib/hash.js';
import { parseJson, rateLimitKey } from '../../lib/http.js';
import { sendMail } from '../../lib/mailer.js';
import { hit, rateLimit } from '../../lib/rate_limit.js';
import { generateToken } from '../../lib/token.js';
import type { Teacher } from '../../lib/teachers.js';
import { noAccountError } from '../core.js';
import type { LoginProvider } from '../provider.js';

export const LOGIN_LINK_MS = 15 * 60 * 1000;
const LINK_WINDOW_MS = 15 * 60 * 1000;

const requestSchema = z.object({ email: z.string().trim().toLowerCase().email().max(255) });
const verifySchema = z.object({ token: z.string().min(10).max(200) });

// Creates a link for a known teacher and mails it. Does nothing for unknown emails.
// The caller answers 202 in both cases; mail is sent in the background so response
// time does not reveal whether the address exists.
export async function requestLoginLink(db: SQLInstance, email: string): Promise<void> {
  const rows = await db<Teacher[]>`
    SELECT t.id, t.email, t.display_name AS displayName
    FROM teacher_identities i JOIN teachers t ON t.id = i.teacher_id
    WHERE i.provider = 'email' AND i.subject = ${email}
  `;
  const teacher = rows[0];
  if (!teacher) return;

  const token = generateToken();
  const now = new Date();
  await db`
    INSERT INTO login_tokens (teacher_id, token_hash, expires_at, created_at)
    VALUES (${teacher.id}, ${hashToken(token)}, ${new Date(now.getTime() + LOGIN_LINK_MS)}, ${now})
  `;

  const link = `${config().publicTeacherUrl}/auth/verify?token=${token}`;
  void sendMail({
    to: email,
    subject: 'Dein J;DE-Anmeldelink',
    text:
      `Hallo ${teacher.displayName},\n\nmit diesem Link meldest du dich bei J;DE an:\n${link}\n\n` +
      `Der Link funktioniert nur einmal und ist 15 Minuten gültig. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.`,
    html:
      `<p>Hallo ${escapeHtml(teacher.displayName)},</p><p><a href="${link}">Bei J;DE anmelden</a></p>` +
      `<p>Der Link funktioniert nur einmal und ist 15 Minuten gültig. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.</p>`,
  }).catch((err) => console.error('sign-in mail failed', err));
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

// Claims the link (single use) and returns the email identity it was issued for.
export async function claimLoginLink(db: SQLInstance, token: string): Promise<string> {
  const hash = hashToken(token);
  const now = new Date();

  // Claim the link atomically so two concurrent requests cannot both succeed.
  const claim = await db`
    UPDATE login_tokens SET used_at = ${now}
    WHERE token_hash = ${hash} AND used_at IS NULL AND expires_at > ${now}
  `;
  if (claim.affectedRows !== 1) {
    const rows = await db<{ expiresAt: Date; usedAt: Date | null }[]>`
      SELECT expires_at AS expiresAt, used_at AS usedAt FROM login_tokens WHERE token_hash = ${hash}
    `;
    const row = rows[0];
    if (row && !row.usedAt && row.expiresAt <= now) {
      throw new AppError(410, 'LINK_EXPIRED', 'This sign-in link has expired.');
    }
    throw new AppError(400, 'LINK_INVALID', 'This sign-in link is not valid or was already used.');
  }

  const rows = await db<{ subject: string }[]>`
    SELECT i.subject
    FROM login_tokens l JOIN teacher_identities i ON i.teacher_id = l.teacher_id AND i.provider = 'email'
    WHERE l.token_hash = ${hash}
  `;
  // The identity vanished between request and verify.
  if (!rows[0]) throw noAccountError();
  return rows[0].subject;
}

// Why a claim failed, as written to the audit log. NO_ACCOUNT (identity vanished) is audited by the route, not by completeLogin.
const LINK_FAILURE_REASONS: Record<string, 'link_invalid' | 'link_expired' | 'no_account'> = {
  LINK_INVALID: 'link_invalid',
  LINK_EXPIRED: 'link_expired',
  NO_ACCOUNT: 'no_account',
};

export const emailProvider: LoginProvider = {
  id: 'email',
  label: 'Anmeldelink per E-Mail',
  kind: 'email-link',
  routes(core) {
    const routes = new Hono();

    routes.post('/request-link', async (c) => {
      const { email } = await parseJson(c, requestSchema);
      // Limits apply whether or not the address exists, so they reveal nothing.
      if (!hit(`link-ip:${rateLimitKey(c)}`, 20, LINK_WINDOW_MS) || !hit(`link-email:${email}`, 5, LINK_WINDOW_MS)) {
        await auditThrottled(c, { actorType: 'anonymous', event: 'teacher.rate_limited', detail: { limiter: 'request-link' } });
        throw new AppError(429, 'RATE_LIMITED', 'Too many sign-in requests. Please try again in a few minutes.');
      }
      await requestLoginLink(getDb(), email);
      // Also for unknown addresses: that is what makes probing visible.
      await audit(c, { actorType: 'anonymous', event: 'teacher.link_requested', detail: { email } });
      return c.json({ ok: true }, 202);
    });

    routes.post('/verify', rateLimit('verify', 30, 60_000, (c) => auditThrottled(c, { actorType: 'anonymous', event: 'teacher.rate_limited', detail: { limiter: 'verify' } })), async (c) => {
      const { token } = await parseJson(c, verifySchema);
      let subject: string;
      try {
        subject = await claimLoginLink(getDb(), token);
      } catch (err) {
        const reason = err instanceof AppError ? LINK_FAILURE_REASONS[err.code] : undefined;
        if (reason) await audit(c, { actorType: 'anonymous', event: 'teacher.login_failed', detail: { provider: 'email', reason } });
        throw err;
      }
      const session = await core.completeLogin({ provider: 'email', subject }, c);
      return c.json({ token: session.token, expiresAt: session.expiresAt.toISOString(), teacher: session.teacher });
    });

    return routes;
  },
};
