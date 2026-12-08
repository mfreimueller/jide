import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { app, handleError } from '../src/app.js';
import { createLoginCore } from '../src/auth/core.js';
import type { LoginProvider } from '../src/auth/provider.js';
import { enabledProviders } from '../src/auth/registry.js';
import { buildTeacherAuthRoutes } from '../src/auth/routes.js';
import { emailProvider } from '../src/auth/providers/email.js';
import { config, validateConfig } from '../src/config.js';
import { addTeacher } from '../src/lib/teachers.js';
import { useTestDb } from './helpers.js';

const t = useTestDb();

// A test-only provider that signs in whoever posts a subject (stands in for a real redirect/credentials provider).
const fakeProvider: LoginProvider = {
  id: 'fake',
  label: 'Fake',
  kind: 'credentials',
  routes(core) {
    const r = new Hono();
    r.post('/login', async (c) => {
      const { subject } = (await c.req.json()) as { subject: string };
      const s = await core.completeLogin({ provider: 'fake', subject });
      return c.json({ token: s.token });
    });
    return r;
  },
};

function appWith(providers: LoginProvider[]) {
  const a = new Hono();
  a.route('/api/teacher', buildTeacherAuthRoutes(providers));
  a.onError(handleError);
  return a;
}

const postJson = (a: { request: typeof app.request }, path: string, body: unknown) =>
  a.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const sessionCount = async () =>
  Number((await t.current().db<{ n: number }[]>`SELECT COUNT(*) AS n FROM teacher_sessions`)[0]!.n);

describe('GET /api/teacher/auth/providers', () => {
  it('lists the default provider email without sign-in', async () => {
    const res = await app.request('/api/teacher/auth/providers');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      providers: [{ id: 'email', label: 'Anmeldelink per E-Mail', kind: 'email-link' }],
    });
  });

  it('lists enabled providers in the given order', async () => {
    const res = await appWith([fakeProvider, emailProvider]).request('/api/teacher/auth/providers');
    const body = (await res.json()) as { providers: { id: string }[] };
    expect(body.providers.map((p) => p.id)).toEqual(['fake', 'email']);
  });
});

describe('mounting', () => {
  it('serves email at /auth and other providers at /auth/<id>', async () => {
    const a = appWith([emailProvider, fakeProvider]);
    expect((await postJson(a, '/api/teacher/auth/request-link', { email: 'x@school.edu' })).status).toBe(202);
    expect((await postJson(a, '/api/teacher/auth/fake/login', { subject: 'nobody' })).status).toBe(401);
  });

  it('answers 404 for the email routes when email is not enabled', async () => {
    const a = appWith([fakeProvider]);
    expect((await postJson(a, '/api/teacher/auth/request-link', { email: 'x@school.edu' })).status).toBe(404);
    expect((await postJson(a, '/api/teacher/auth/verify', { token: 'f'.repeat(64) })).status).toBe(404);
    expect((await postJson(a, '/api/teacher/auth/email/request-link', { email: 'x@school.edu' })).status).toBe(404);
  });

  it('rejects invalid or reserved provider ids', () => {
    for (const id of ['Bad', 'a/b', 'providers', 'logout']) {
      expect(() => buildTeacherAuthRoutes([{ ...fakeProvider, id }])).toThrow(/Invalid login provider id/);
    }
  });
});

describe('completeLogin', () => {
  it('answers 401 NO_ACCOUNT for an unknown identity and creates no session', async () => {
    const a = appWith([fakeProvider]);
    const before = await sessionCount();
    const res = await postJson(a, '/api/teacher/auth/fake/login', { subject: 'ghost' });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: 'NO_ACCOUNT' });
    expect(await sessionCount()).toBe(before);
  });

  it('signs in a teacher linked to the identity', async () => {
    const db = t.current().db;
    const { teacher } = await addTeacher(db, 'fake@school.edu', 'Fay Ke');
    await db`INSERT INTO teacher_identities (teacher_id, provider, subject, created_at) VALUES (${teacher.id}, 'fake', 'uid-1', ${new Date()})`;
    const a = appWith([fakeProvider]);
    const res = await postJson(a, '/api/teacher/auth/fake/login', { subject: 'uid-1' });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    const me = await app.request('/api/teacher/me', { headers: { Authorization: `Bearer ${token}` } });
    expect(await me.json()).toMatchObject({ teacher: { id: teacher.id } });
  });

  it('does not sign in an email identity through another provider', async () => {
    await addTeacher(t.current().db, 'mail@school.edu', 'Mia Il');
    const before = await sessionCount();
    const res = await postJson(appWith([fakeProvider]), '/api/teacher/auth/fake/login', { subject: 'mail@school.edu' });
    expect(res.status).toBe(401);
    expect(await sessionCount()).toBe(before);
  });

  it('rejects an identity of another provider', async () => {
    await addTeacher(t.current().db, 'mismatch@school.edu', 'Mis Match');
    const before = await sessionCount();
    await expect(
      createLoginCore('fake').completeLogin({ provider: 'email', subject: 'mismatch@school.edu' })
    ).rejects.toThrow(/provider/);
    expect(await sessionCount()).toBe(before);
  });
});

describe('LOGIN_PROVIDERS', () => {
  const env = (v: string | undefined) => ({ LOGIN_PROVIDERS: v }) as NodeJS.ProcessEnv;

  it('defaults to email', () => {
    expect(config().loginProviders).toEqual(['email']);
    expect(enabledProviders().map((p) => p.id)).toEqual(['email']);
    expect(() => validateConfig(env(undefined))).not.toThrow();
    expect(() => validateConfig(env('email'))).not.toThrow();
  });

  it('rejects unknown, empty and duplicate lists at startup', () => {
    expect(() => validateConfig(env('email,ldap'))).toThrow(/unknown provider\(s\): ldap/);
    expect(() => validateConfig(env(''))).toThrow(/at least one provider/);
    expect(() => validateConfig(env(' , '))).toThrow(/at least one provider/);
    expect(() => validateConfig(env('email,email'))).toThrow(/twice/);
  });
});
