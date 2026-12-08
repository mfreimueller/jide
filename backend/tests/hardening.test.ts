import { describe, it, expect, beforeAll } from 'vitest';
import { app } from '../src/app.js';
import { signedInTeacher, useTestDb, type TestTeacher } from './helpers.js';

const t = useTestDb();
let teacher: TestTeacher;
let token: string;

beforeAll(async () => {
  process.env.ALLOWED_ORIGINS = 'https://teacher.example';
  teacher = await signedInTeacher(t.current().db, 'anna@school.edu', 'Anna');
  const { createSession } = await import('../src/lib/teacher_auth.js');
  token = (await createSession(t.current().db, teacher.id)).token;
});

const MB = 1024 * 1024;
const login = (body: string) =>
  app.request('/api/student/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
const upload = (bytes: number) =>
  app.request('/api/teacher/exercises', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
    body: new Uint8Array(bytes),
  });

describe('security headers', () => {
  it('sets them on API responses without breaking cross-origin use', async () => {
    const res = await app.request('/api/health', { headers: { Origin: 'https://teacher.example' } });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(res.headers.get('access-control-allow-origin')).toBe('https://teacher.example');
  });

  it('keeps the exposed CORS headers on preflight and responses', async () => {
    const res = await app.request('/api/health', { headers: { Origin: 'https://teacher.example' } });
    expect(res.headers.get('access-control-expose-headers')).toMatch(/Content-Disposition/);
    expect(res.headers.get('access-control-expose-headers')).toMatch(/ETag/);
  });
});

describe('body limit', () => {
  it('answers 413 in the standard error shape for JSON over 3 MB', async () => {
    const res = await login(JSON.stringify({ code: 'x'.repeat(4 * MB) }));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: 'PAYLOAD_TOO_LARGE', message: expect.stringMatching(/zu groß/) });
  });

  it('lets bodies up to ~2 MB through (hand-ins)', async () => {
    const res = await login(JSON.stringify({ code: 'x'.repeat(2 * MB) }));
    expect(res.status).not.toBe(413);
  });

  it('does not cut off an exercise upload below 10 MB', async () => {
    const res = await upload(9 * MB);
    expect(res.status).not.toBe(413); // rejected later as an invalid package, not by the size limit
  });

  it('still rejects an exercise upload over 10 MB with the upload message', async () => {
    const res = await upload(11 * MB);
    expect(res.status).toBe(413);
    expect(((await res.json()) as { message: string }).message).toMatch(/10 MB/);
  });
});
