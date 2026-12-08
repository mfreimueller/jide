import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { app } from '../src/app.js';
import { de, en } from '../src/i18n.js';
import { setMailSender, type Mail } from '../src/lib/mailer.js';
import { resetRateLimits } from '../src/lib/rate_limit.js';
import { addTeacher } from '../src/lib/teachers.js';
import { createSession } from '../src/auth/core.js';
import { useTestDb } from './helpers.js';

const t = useTestDb();
let mails: Mail[] = [];
let token: string;

beforeAll(async () => {
  setMailSender(async (m) => {
    mails.push(m);
  });
  await addTeacher(t.current().db, 'eva@school.edu', 'Eva Lehrerin');
  const { teacher } = await addTeacher(t.current().db, 'anna@school.edu', 'Anna');
  token = (await createSession(t.current().db, teacher.id)).token;
});
afterAll(() => setMailSender(null));
beforeEach(() => {
  mails = [];
  resetRateLimits();
});

type Msg = { error: string; message: string };

function request(path: string, opts: { lang?: string; method?: string; body?: unknown; auth?: boolean } = {}) {
  return app.request(path, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(opts.lang === undefined ? {} : { 'Accept-Language': opts.lang }),
      ...(opts.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

describe('dictionaries', () => {
  it('have the same keys in German and English', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [p + k] : keys(v as object, `${p}${k}.`)));
    expect(keys(en)).toEqual(keys(de));
  });
});

describe('error messages follow Accept-Language', () => {
  it.each([
    ['en', 'This code is not valid. Please check it or ask your teacher.'],
    ['en-US,en;q=0.9,de;q=0.8', 'This code is not valid. Please check it or ask your teacher.'],
    ['de', 'Dieser Code ist ungültig. Bitte prüfe ihn oder frage deine Lehrkraft.'],
    [undefined, 'Dieser Code ist ungültig. Bitte prüfe ihn oder frage deine Lehrkraft.'],
    ['fr-FR,fr;q=0.9', 'Dieser Code ist ungültig. Bitte prüfe ihn oder frage deine Lehrkraft.'],
  ])('student invalid code (Accept-Language %s)', async (lang, message) => {
    const res = await app.request('/api/student/me', {
      headers: { Authorization: 'Bearer NOPE-NOPE', ...(lang === undefined ? {} : { 'Accept-Language': lang }) },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'UNAUTHORIZED', message });
  });

  it('unknown route, 404', async () => {
    expect(await (await request('/api/nope', { lang: 'en' })).json()).toEqual({ error: 'NOT_FOUND', message: 'No such route.' });
    expect(await (await request('/api/nope')).json()).toEqual({ error: 'NOT_FOUND', message: 'Diese Adresse gibt es nicht.' });
  });

  it('missing record, 404 (code unchanged)', async () => {
    const get = async (lang?: string) =>
      (await app.request('/api/teacher/courses/999999', {
        headers: { Authorization: `Bearer ${token}`, ...(lang ? { 'Accept-Language': lang } : {}) },
      })).json();
    expect(await get('en')).toEqual({ error: 'NOT_FOUND', message: 'Course not found.' });
    expect(await get()).toEqual({ error: 'NOT_FOUND', message: 'Kurs nicht gefunden.' });
  });

  it('unauthorised teacher call', async () => {
    expect(await (await request('/api/teacher/courses', { lang: 'en' })).json()).toEqual({ error: 'UNAUTHORIZED', message: 'Please sign in.' });
    expect(await (await request('/api/teacher/courses')).json()).toEqual({ error: 'UNAUTHORIZED', message: 'Bitte melde dich an.' });
  });

  it('rate limit', async () => {
    const email = 'limit@school.edu';
    for (let i = 0; i < 5; i++) await request('/api/teacher/auth/request-link', { body: { email } });
    const en429 = await request('/api/teacher/auth/request-link', { body: { email }, lang: 'en' });
    expect(en429.status).toBe(429);
    expect(await en429.json()).toEqual({ error: 'RATE_LIMITED', message: 'Too many sign-in requests. Please try again in a few minutes.' });
    const de429 = await request('/api/teacher/auth/request-link', { body: { email } });
    expect(await de429.json()).toEqual({
      error: 'RATE_LIMITED',
      message: 'Zu viele Anmelde-Anfragen. Bitte versuche es in ein paar Minuten noch einmal.',
    });
  });

  it('validation: own and zod messages', async () => {
    const enBody = (await (await request('/api/student/login', { body: {}, lang: 'en' })).json()) as Msg;
    expect(enBody).toEqual({ error: 'VALIDATION', message: 'code: Please enter your code.' });
    const deBody = (await (await request('/api/student/login', { body: {} })).json()) as Msg;
    expect(deBody).toEqual({ error: 'VALIDATION', message: 'code: Bitte gib deinen Code ein.' });
    const enEmail = (await (await request('/api/teacher/auth/request-link', { body: { email: 'x' }, lang: 'en' })).json()) as Msg;
    expect(enEmail.error).toBe('VALIDATION');
    expect(enEmail.message).toMatch(/^email: Invalid/);
    const deEmail = (await (await request('/api/teacher/auth/request-link', { body: { email: 'x' } })).json()) as Msg;
    expect(deEmail.message).toMatch(/^email: Ungültig/);
  });

  it('invalid JSON', async () => {
    const res = await app.request('/api/student/login', { method: 'POST', body: '{', headers: { 'Accept-Language': 'en' } });
    expect(await res.json()).toEqual({ error: 'VALIDATION', message: 'The request body is not valid JSON.' });
  });
});

describe('sign-in email language = language of the request', () => {
  const requestLink = (lang?: string) => request('/api/teacher/auth/request-link', { body: { email: 'eva@school.edu' }, lang });

  it('English', async () => {
    expect((await requestLink('en-GB')).status).toBe(202);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe('Your J;DE sign-in link');
    expect(mails[0]!.text).toContain('Hello Eva Lehrerin,');
    expect(mails[0]!.text).toContain('use this link to sign in to J;DE:');
    expect(mails[0]!.html).toContain('Sign in to J;DE');
  });

  it('German', async () => {
    await requestLink('de-AT');
    expect(mails[0]!.subject).toBe('Dein J;DE-Anmeldelink');
    expect(mails[0]!.text).toContain('Hallo Eva Lehrerin,');
  });

  it('German without header and for unsupported languages', async () => {
    await requestLink();
    await requestLink('fr');
    expect(mails.map((m) => m.subject)).toEqual(['Dein J;DE-Anmeldelink', 'Dein J;DE-Anmeldelink']);
  });
});
