import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { app } from '../src/app.js';
import { config, validateConfig } from '../src/config.js';
import { hashToken } from '../src/lib/hash.js';
import { runMaintenance } from '../src/lib/maintenance.js';
import { setMailSender, type Mail } from '../src/lib/mailer.js';
import { resetRateLimits } from '../src/lib/rate_limit.js';
import { addTeacher } from '../src/lib/teachers.js';
import { STUDENT_MAX_FAILURES } from '../src/middleware/student_auth.js';
import { signedInTeacher, useTestDb, type TestTeacher } from './helpers.js';

const t = useTestDb();
const db = () => t.current().db;
const IP = '10.1.2.3';
let mails: Mail[] = [];
let teacher: TestTeacher;

beforeAll(async () => {
  setMailSender(async (m) => {
    mails.push(m);
  });
  teacher = await signedInTeacher(db(), 'anna@school.edu', 'Anna');
});
afterAll(() => setMailSender(null));
afterEach(() => vi.useRealTimers());
beforeEach(async () => {
  mails = [];
  resetRateLimits();
  await db()`DELETE FROM audit_log`;
});

interface Row {
  actor_type: string;
  actor_id: number | null;
  event: string;
  ip: string | null;
  detail: unknown;
}

async function rows(event?: string): Promise<Row[]> {
  const all = await db()<Row[]>`SELECT actor_type, actor_id, event, ip, detail FROM audit_log ORDER BY id`;
  return all
    .filter((r) => !event || r.event === event)
    .map((r) => ({ ...r, detail: typeof r.detail === 'string' ? JSON.parse(r.detail) : r.detail }));
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP, ...headers },
    body: JSON.stringify(body),
  });
const requestLink = (email: string) => post('/api/teacher/auth/request-link', { email });
const verify = (token: string) => post('/api/teacher/auth/verify', { token });
const linkToken = (m: Mail) => /token=([a-f0-9]+)/.exec(m.text)![1]!;

describe('audit events', () => {
  it('teacher.link_requested for a known and for an unknown address', async () => {
    expect((await requestLink('anna@school.edu')).status).toBe(202);
    expect((await requestLink('nobody@school.edu')).status).toBe(202);
    const r = await rows('teacher.link_requested');
    expect(r.map((x) => x.detail)).toEqual([{ email: 'anna@school.edu' }, { email: 'nobody@school.edu' }]);
    for (const x of r) expect(x).toMatchObject({ actor_type: 'anonymous', actor_id: null, ip: IP });
    expect(JSON.stringify(r)).not.toContain(linkToken(mails[0]!));
  });

  it('no link_requested row for a request refused by the rate limit, but teacher.rate_limited', async () => {
    for (let i = 0; i < 5; i++) await requestLink('nobody@school.edu');
    await db()`DELETE FROM audit_log`;
    expect((await requestLink('nobody@school.edu')).status).toBe(429);
    expect(await rows('teacher.link_requested')).toHaveLength(0);
    expect(await rows('teacher.rate_limited')).toMatchObject([
      { actor_type: 'anonymous', actor_id: null, ip: IP, detail: { limiter: 'request-link' } },
    ]);
  });

  it('teacher.login with the provider, and teacher.logout', async () => {
    await requestLink('anna@school.edu');
    const res = await verify(linkToken(mails[0]!));
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    expect(await rows('teacher.login')).toMatchObject([
      { actor_type: 'teacher', actor_id: teacher.id, ip: IP, detail: { provider: 'email' } },
    ]);
    expect(JSON.stringify(await rows())).not.toContain(token);
    expect(JSON.stringify(await rows())).not.toContain(linkToken(mails[0]!));

    const out = await app.request('/api/teacher/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'x-forwarded-for': IP },
    });
    expect(out.status).toBe(200);
    expect(await rows('teacher.logout')).toMatchObject([{ actor_type: 'teacher', actor_id: teacher.id, ip: IP, detail: null }]);
  });

  it('teacher.login_failed link_invalid for an unknown or used link', async () => {
    expect((await verify('a'.repeat(40))).status).toBe(400);
    expect(await rows('teacher.login_failed')).toMatchObject([
      { actor_type: 'anonymous', actor_id: null, ip: IP, detail: { provider: 'email', reason: 'link_invalid' } },
    ]);
  });

  it('teacher.login_failed link_expired', async () => {
    const token = 'b'.repeat(40);
    const past = new Date(Date.now() - 60_000);
    await db()`
      INSERT INTO login_tokens (teacher_id, token_hash, expires_at, created_at)
      VALUES (${teacher.id}, ${hashToken(token)}, ${past}, ${past})
    `;
    expect((await verify(token)).status).toBe(410);
    expect(await rows('teacher.login_failed')).toMatchObject([
      { detail: { provider: 'email', reason: 'link_expired' } },
    ]);
    expect(JSON.stringify(await rows())).not.toContain(token);
  });

  it('teacher.login_failed no_account when the identity is gone', async () => {
    const { teacher: bob } = await addTeacher(db(), 'bob@school.edu', 'Bob');
    await requestLink('bob@school.edu');
    await db()`DELETE FROM teacher_identities WHERE teacher_id = ${bob.id}`;
    expect((await verify(linkToken(mails[0]!))).status).toBe(401);
    expect(await rows('teacher.login_failed')).toMatchObject([
      { actor_type: 'anonymous', actor_id: null, detail: { provider: 'email', reason: 'no_account' } },
    ]);
  });

  it('teacher.rate_limited for the verify limit', async () => {
    for (let i = 0; i < 30; i++) await verify('c'.repeat(40));
    await db()`DELETE FROM audit_log`;
    expect((await verify('c'.repeat(40))).status).toBe(429);
    expect(await rows('teacher.rate_limited')).toMatchObject([
      { actor_type: 'anonymous', actor_id: null, ip: IP, detail: { limiter: 'verify' } },
    ]);
  });

  it('student.rate_limited when the 429 is answered; ordinary failed logins are not logged', async () => {
    const login = () => post('/api/student/login', { code: 'WRONG-CODE' });
    for (let i = 0; i < STUDENT_MAX_FAILURES - 1; i++) expect((await login()).status).toBe(401);
    expect(await rows()).toHaveLength(0);
    expect((await login()).status).toBe(429);
    expect(await rows('student.rate_limited')).toMatchObject([
      { actor_type: 'anonymous', actor_id: null, ip: IP, detail: null },
    ]);
  });

  it('student.code_reset, api_key.created and api_key.revoked', async () => {
    const course = (await (await teacher.call('POST', '/api/teacher/courses', { subject: 'POS', className: '1AHIF' })).json()) as {
      course: { id: number };
    };
    const students = (await (
      await teacher.call('POST', `/api/teacher/courses/${course.course.id}/students`, { names: 'Eva Maier' })
    ).json()) as { students: { id: number; code: string }[] };
    const student = students.students[0]!;
    const reset = await teacher.call('POST', `/api/teacher/courses/${course.course.id}/students/${student.id}/reset-code`);
    expect(reset.status).toBe(200);
    const newCode = ((await reset.json()) as { student: { code: string } }).student.code;
    expect(await rows('student.code_reset')).toMatchObject([
      { actor_type: 'teacher', actor_id: teacher.id, detail: { studentId: student.id, courseId: course.course.id } },
    ]);
    const dump = JSON.stringify(await rows());
    expect(dump).not.toContain(student.code);
    expect(dump).not.toContain(newCode);

    const created = await teacher.call('POST', '/api/teacher/api-keys', { name: 'Grader' });
    expect(created.status).toBe(201);
    const { apiKey, key } = (await created.json()) as { apiKey: { id: number }; key: string };
    expect(await rows('api_key.created')).toMatchObject([
      { actor_type: 'teacher', actor_id: teacher.id, detail: { apiKeyId: apiKey.id, name: 'Grader' } },
    ]);
    expect(JSON.stringify(await rows())).not.toContain(key);

    expect((await teacher.call('DELETE', `/api/teacher/api-keys/${apiKey.id}`)).status).toBe(204);
    expect(await rows('api_key.revoked')).toMatchObject([
      { actor_type: 'teacher', actor_id: teacher.id, detail: { apiKeyId: apiKey.id } },
    ]);
  });
});

describe('throttled rate-limit events', () => {
  const OTHER_IP = '10.9.9.9';
  const studentLogin = (ip: string) => post('/api/student/login', { code: 'WRONG-CODE' }, { 'x-forwarded-for': ip });
  const verifyFrom = (ip: string) => post('/api/teacher/auth/verify', { token: 'd'.repeat(40) }, { 'x-forwarded-for': ip });

  it('writes one student.rate_limited row per address per minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    for (let i = 0; i < STUDENT_MAX_FAILURES - 1; i++) await studentLogin(IP);
    for (let i = 0; i < 100; i++) expect((await studentLogin(IP)).status).toBe(429);
    expect(await rows('student.rate_limited')).toHaveLength(1);

    vi.setSystemTime(new Date('2026-12-08T10:01:01Z'));
    expect((await studentLogin(IP)).status).toBe(429);
    expect(await rows('student.rate_limited')).toHaveLength(2);

    for (let i = 0; i < STUDENT_MAX_FAILURES; i++) await studentLogin(OTHER_IP);
    const r = await rows('student.rate_limited');
    expect(r.map((x) => x.ip)).toEqual([IP, IP, OTHER_IP]);
  });

  it('writes one teacher.rate_limited row per address per minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    for (let i = 0; i < 30; i++) await verifyFrom(IP);
    for (let i = 0; i < 100; i++) expect((await verifyFrom(IP)).status).toBe(429);
    expect(await rows('teacher.rate_limited')).toHaveLength(1);

    // The verify window (60 s) has passed too, so the limiter lets requests through; exhaust it again.
    vi.setSystemTime(new Date('2026-12-08T10:01:01Z'));
    for (let i = 0; i < 30; i++) await verifyFrom(IP);
    expect((await verifyFrom(IP)).status).toBe(429);
    expect(await rows('teacher.rate_limited')).toHaveLength(2);

    for (let i = 0; i < 30; i++) await verifyFrom(OTHER_IP);
    expect((await verifyFrom(OTHER_IP)).status).toBe(429);
    expect((await rows('teacher.rate_limited')).map((x) => x.ip)).toEqual([IP, IP, OTHER_IP]);
  });
});

describe('runMaintenance', () => {
  it('deletes only audit rows older than the retention', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const day = 24 * 60 * 60 * 1000;
    const days = config().auditRetentionDays;
    expect(days).toBe(180);
    const insert = (at: Date, event: string) =>
      db()`INSERT INTO audit_log (created_at, actor_type, event) VALUES (${at}, 'anonymous', ${event})`;
    await insert(new Date(now.getTime() - (days + 1) * day), 'old');
    await insert(new Date(now.getTime() - (days - 1) * day), 'recent');
    await insert(now, 'new');
    await runMaintenance(db(), now);
    expect((await rows()).map((r) => r.event)).toEqual(['recent', 'new']);
  });
});

describe('AUDIT_RETENTION_DAYS', () => {
  it('is rejected by validateConfig unless an integer >= 1', () => {
    for (const bad of ['0', 'abc', '-5', '1.5', '10d']) {
      expect(() => validateConfig({ AUDIT_RETENTION_DAYS: bad } as NodeJS.ProcessEnv), bad).toThrow(/AUDIT_RETENTION_DAYS/);
    }
    for (const ok of ['1', '180', undefined]) {
      expect(() => validateConfig({ AUDIT_RETENTION_DAYS: ok } as NodeJS.ProcessEnv), String(ok)).not.toThrow();
    }
  });
});

// Last: drops the table.
describe('a failing audit write', () => {
  it('does not fail the request', async () => {
    await db().unsafe('DROP TABLE audit_log');
    const res = await requestLink('anna@school.edu');
    expect(res.status).toBe(202);
    expect(mails).toHaveLength(1);
    const login = await verify(linkToken(mails[0]!));
    expect(login.status).toBe(200);
  });
});
