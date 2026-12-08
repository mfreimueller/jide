import { describe, it, expect, beforeEach } from 'vitest';
import { app } from '../src/app.js';
import { SESSION_MS } from '../src/auth/core.js';
import { hashToken } from '../src/lib/hash.js';
import { runMaintenance } from '../src/lib/maintenance.js';
import { resetRateLimits } from '../src/lib/rate_limit.js';
import { addTeacher } from '../src/lib/teachers.js';
import { createSession } from '../src/auth/core.js';
import { useTestDb } from './helpers.js';

const t = useTestDb();
const db = () => t.current().db;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  resetRateLimits();
  await db()`DELETE FROM teacher_sessions`;
  await db()`DELETE FROM login_tokens`;
  await db()`DELETE FROM audit_log`;
});

const me = (token: string) => app.request('/api/teacher/me', { headers: { Authorization: `Bearer ${token}` } });
const logoutAll = (token: string) =>
  app.request('/api/teacher/auth/logout-all', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
const expiryOf = async (token: string) =>
  (await db()<{ at: Date }[]>`SELECT expires_at AS at FROM teacher_sessions WHERE token_hash = ${hashToken(token)}`)[0]!.at;

async function newTeacher(email: string) {
  const { teacher } = await addTeacher(db(), email, email);
  const { token } = await createSession(db(), teacher.id);
  return { id: teacher.id, token };
}

describe('sliding sessions', () => {
  it('pushes expires_at to 30 days after the last use and reports it on /me', async () => {
    const a = await newTeacher('a@school.edu');
    const old = new Date(Date.now() + 5 * DAY);
    await db()`UPDATE teacher_sessions SET expires_at = ${old}`;
    const res = await me(a.token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { expiresAt: string };
    const after = (await expiryOf(a.token)).getTime();
    expect(Math.abs(after - (Date.now() + SESSION_MS))).toBeLessThan(5000);
    expect(Math.abs(new Date(body.expiresAt).getTime() - after)).toBeLessThan(2000);
  });

  it('does not write again within a minute', async () => {
    const a = await newTeacher('a@school.edu');
    await db()`UPDATE teacher_sessions SET expires_at = ${new Date(Date.now() + 5 * DAY)}`;
    await me(a.token);
    const first = await expiryOf(a.token);
    // Pretend the stored value is 30 s behind: still inside the one-minute window.
    const nearly = new Date(first.getTime() - 30_000);
    await db()`UPDATE teacher_sessions SET expires_at = ${nearly}`;
    await me(a.token);
    expect((await expiryOf(a.token)).getTime()).toBe(nearly.getTime());
  });

  it('does not revive an expired session', async () => {
    const a = await newTeacher('a@school.edu');
    await db()`UPDATE teacher_sessions SET expires_at = ${new Date(Date.now() - 1000)}`;
    expect((await me(a.token)).status).toBe(401);
    expect((await expiryOf(a.token)).getTime()).toBeLessThan(Date.now());
  });
});

describe('POST /api/teacher/auth/logout-all', () => {
  it('needs a session', async () => {
    expect((await app.request('/api/teacher/auth/logout-all', { method: 'POST' })).status).toBe(401);
  });

  it("removes all of the teacher's sessions, including the current one, but not another teacher's", async () => {
    const a = await newTeacher('a@school.edu');
    const a2 = await createSession(db(), a.id);
    const b = await newTeacher('b@school.edu');
    const res = await logoutAll(a.token);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((await me(a.token)).status).toBe(401);
    expect((await me(a2.token)).status).toBe(401);
    expect((await me(b.token)).status).toBe(200);
    const left = await db()<{ n: number }[]>`SELECT COUNT(*) AS n FROM teacher_sessions WHERE teacher_id = ${a.id}`;
    expect(Number(left[0]!.n)).toBe(0);
  });

  it('writes a teacher.logout_all audit row without detail', async () => {
    const a = await newTeacher('a@school.edu');
    await logoutAll(a.token);
    const rows = await db()<{ actor_type: string; actor_id: number; detail: unknown }[]>`
      SELECT actor_type, actor_id, detail FROM audit_log WHERE event = 'teacher.logout_all'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_type: 'teacher', actor_id: a.id, detail: null });
  });
});

describe('runMaintenance cleanup', () => {
  it('deletes expired sessions and login tokens expired more than a day ago', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const a = await newTeacher('a@school.edu');
    await db()`DELETE FROM teacher_sessions`;
    const session = (hash: string, expires: Date) =>
      db()`INSERT INTO teacher_sessions (teacher_id, token_hash, expires_at, created_at) VALUES (${a.id}, ${hash}, ${expires}, ${now})`;
    await session('s-expired'.padEnd(64, '0'), new Date(now.getTime() - 1000));
    await session('s-valid'.padEnd(64, '0'), new Date(now.getTime() + 1000));
    const token = (hash: string, expires: Date, used: Date | null) =>
      db()`INSERT INTO login_tokens (teacher_id, token_hash, expires_at, used_at, created_at) VALUES (${a.id}, ${hash}, ${expires}, ${used}, ${now})`;
    await token('t-old-unused'.padEnd(64, '0'), new Date(now.getTime() - 2 * DAY), null);
    await token('t-old-used'.padEnd(64, '0'), new Date(now.getTime() - 2 * DAY), new Date(now.getTime() - 3 * DAY));
    await token('t-recent'.padEnd(64, '0'), new Date(now.getTime() - 3600_000), null);
    await token('t-future'.padEnd(64, '0'), new Date(now.getTime() + 3600_000), null);

    await runMaintenance(db(), now);

    const s = await db()<{ token_hash: string }[]>`SELECT token_hash FROM teacher_sessions`;
    expect(s.map((r) => r.token_hash.replace(/0+$/, ''))).toEqual(['s-valid']);
    const l = await db()<{ token_hash: string }[]>`SELECT token_hash FROM login_tokens ORDER BY id`;
    expect(l.map((r) => r.token_hash.replace(/0+$/, ''))).toEqual(['t-recent', 't-future']);
  });
});
