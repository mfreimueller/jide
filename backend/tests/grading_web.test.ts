import { beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { app } from '../src/app.js';
import { createSession } from '../src/auth/core.js';
import { signedInTeacher, useTestDb, type TestTeacher } from './helpers.js';

// Grading in the teacher web (M22): PUT / DELETE /api/teacher/handins/:id/grade, canGrade, grade.source.
const t = useTestDb();
const json = async (res: Response) => (await res.json()) as any;

let anna: TestTeacher;
let ben: TestTeacher;
let annaKey: string;
let courseId: number;
let students: { id: number; name: string; code: string }[];

const asStudent = (code: string, method: string, p: string, body?: unknown) =>
  app.request(p, {
    method,
    headers: { Authorization: `Bearer ${code}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const hand = (code: string, content = 'a\nb\nc') =>
  asStudent(code, 'POST', '/api/exercises/web-ex/handins', { files: [{ path: 'Main.java', content }], testSummary: { passed: 1, total: 2 } });
const v1 = (id: number, body: unknown) =>
  app.request(`/api/v1/handins/${id}/grade`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${annaKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const put = (who: TestTeacher, id: number | string, body: unknown) => who.call('PUT', `/api/teacher/handins/${id}/grade`, body);
const del = (who: TestTeacher, id: number | string) => who.call('DELETE', `/api/teacher/handins/${id}/grade`);
const detail = async (id: number) => (await json(await anna.call('GET', `/api/teacher/handins/${id}`))).handin;
async function lastHandIn(studentId: number): Promise<number> {
  const rows = await t.current().db<{ id: number }[]>`SELECT MAX(id) AS id FROM handins WHERE student_id = ${studentId}`;
  return Number(rows[0]!.id);
}
const ok = { symbol: 'PLUS_WELLE', comment: 'Gut.', lineComments: [{ path: 'Main.java', line: 2, text: 'Hier.' }] };
const stu = (name: string) => students.find((s) => s.name === name)!;

beforeAll(async () => {
  const db = t.current().db;
  anna = await signedInTeacher(db, 'anna@school.edu', 'Anna');
  ben = await signedInTeacher(db, 'ben@school.edu', 'Ben');
  const key = await json(await anna.call('POST', '/api/teacher/api-keys', { name: 'k' }));
  annaKey = key.key;
  const zip = zipSync({
    'exercise.yaml': strToU8('id: web-ex\ntitle: Web\nfiles:\n  - path: Main.java\nmainFile: Main.java\n'),
    'aufgabe.md': strToU8('# x'),
    'files/Main.java': strToU8('class Main {}'),
  });
  const token = (await createSession(db, anna.id)).token;
  const up = await app.request('/api/teacher/exercises', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
    body: zip as RequestInit['body'],
  });
  expect(up.status).toBe(201);
  courseId = (await json(await anna.call('POST', '/api/teacher/courses', { subject: 'POS', className: '3AHIF' }))).course.id;
  students = (await json(await anna.call('POST', `/api/teacher/courses/${courseId}/students`, { names: 'Ada\nMax\nZoe\nOtto\nNele' }))).students;
  await anna.call('PUT', `/api/teacher/courses/${courseId}/exercises/web-ex`, { unlocked: true });
  for (const n of ['Ada', 'Max', 'Zoe', 'Otto']) expect((await hand(stu(n).code)).status).toBe(201);
  await anna.call('DELETE', `/api/teacher/courses/${courseId}/students/${stu('Otto').id}`);
});

describe('PUT /api/teacher/handins/:id/grade', () => {
  it('saves a grade with source web, locks the exercise and shows it to the student and in the detail', async () => {
    const id = await lastHandIn(stu('Ada').id);
    const res = await put(anna, id, ok);
    expect(res.status).toBe(200);
    expect((await json(res)).gradedAt).toMatch(/^\d{4}-.*Z$/);
    const d = await detail(id);
    expect(d.canGrade).toBe(true);
    expect(d.grade).toEqual({
      symbol: 'PLUS_WELLE',
      comment: 'Gut.',
      gradedAt: expect.stringMatching(/^\d{4}-/),
      source: 'web',
      lineComments: [{ path: 'Main.java', line: 2, text: 'Hier.' }],
    });
    const g = await json(await asStudent(stu('Ada').code, 'GET', '/api/exercises/web-ex/grade'));
    expect(g).toMatchObject({ symbol: 'PLUS_WELLE', comment: 'Gut.', handinId: id, lineComments: [{ path: 'Main.java', line: 2, text: 'Hier.' }] });
    const again = await hand(stu('Ada').code);
    expect(again.status).toBe(409);
    expect((await json(again)).error).toBe('GRADED');
  });

  it('stores source api for the grading API and lets the web replace it (last save wins)', async () => {
    const id = await lastHandIn(stu('Max').id);
    expect((await v1(id, { symbol: 'MINUS', comment: 'api', lineComments: [{ path: 'Main.java', line: 1, text: 'a' }] })).status).toBe(200);
    expect((await detail(id)).grade).toMatchObject({ symbol: 'MINUS', source: 'api' });
    expect((await put(anna, id, { symbol: 'PLUS', comment: 'web', lineComments: [] })).status).toBe(200);
    const d = await detail(id);
    expect(d.grade).toMatchObject({ symbol: 'PLUS', comment: 'web', source: 'web', lineComments: [] });
    // and the API can replace the web grade again
    expect((await v1(id, { symbol: 'WELLE', comment: '', lineComments: [] })).status).toBe(200);
    expect((await detail(id)).grade).toMatchObject({ symbol: 'WELLE', source: 'api' });
    const rows = await t.current().db<{ n: number }[]>`SELECT COUNT(*) AS n FROM grades WHERE student_id = ${stu('Max').id}`;
    expect(Number(rows[0]!.n)).toBe(1);
  });

  it('answers 409 NEWER_HANDIN for an older hand-in and reports canGrade false', async () => {
    const zoe = stu('Zoe');
    const old = await lastHandIn(zoe.id);
    expect((await hand(zoe.code, 'newer')).status).toBe(201);
    const latest = await lastHandIn(zoe.id);
    expect((await detail(old)).canGrade).toBe(false);
    expect((await detail(latest)).canGrade).toBe(true);
    const res = await put(anna, old, ok);
    expect(res.status).toBe(409);
    expect((await json(res)).error).toBe('NEWER_HANDIN');
    expect((await put(anna, latest, ok)).status).toBe(200);
  });

  it('rejects a path that is not a file of the hand-in and keeps the earlier grade', async () => {
    const id = await lastHandIn(stu('Ada').id);
    const res = await put(anna, id, { ...ok, lineComments: [{ path: 'Other.java', line: 1, text: 'x' }] });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe('INVALID_PATH');
    expect((await detail(id)).grade.comment).toBe('Gut.');
  });

  it('validates the body like the API', async () => {
    const id = await lastHandIn(stu('Ada').id);
    for (const body of [{ ...ok, symbol: 'plus' }, { ...ok, comment: 'x'.repeat(2001) }, { symbol: 'PLUS', comment: '' }, { ...ok, lineComments: [{ path: 'Main.java', line: 0, text: 'x' }] }]) {
      const res = await put(anna, id, body);
      expect(res.status).toBe(400);
      expect((await json(res)).error).toBe('VALIDATION');
    }
  });

  it("404s for another teacher's, an archived student's, an unknown and a non-numeric hand-in", async () => {
    const id = await lastHandIn(stu('Ada').id);
    expect((await put(ben, id, ok)).status).toBe(404);
    expect((await put(anna, 999999, ok)).status).toBe(404);
    expect((await put(anna, 'abc', ok)).status).toBe(404);
    expect((await put(anna, await lastHandIn(stu('Otto').id), ok)).status).toBe(404);
  });

  it('needs a teacher session', async () => {
    const id = await lastHandIn(stu('Ada').id);
    const res = await app.request(`/api/teacher/handins/${id}/grade`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ok) });
    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/teacher/handins/:id/grade', () => {
  it('withdraws the grade and its line comments (204) so the student can hand in again', async () => {
    const ada = stu('Ada');
    const id = await lastHandIn(ada.id);
    const res = await del(anna, id);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect((await detail(id)).grade).toBeNull();
    const rows = await t.current().db<{ n: number }[]>`SELECT (SELECT COUNT(*) FROM grades WHERE student_id = ${ada.id}) + (SELECT COUNT(*) FROM grade_comments gc LEFT JOIN grades g ON g.id = gc.grade_id WHERE g.id IS NULL) AS n`;
    expect(Number(rows[0]!.n)).toBe(0);
    expect((await asStudent(ada.code, 'GET', '/api/exercises/web-ex/grade')).status).toBe(404);
    expect((await hand(ada.code, 'again')).status).toBe(201);
  });

  it('404s without a grade, a second time, for another teacher and for an unknown hand-in', async () => {
    const max = await lastHandIn(stu('Max').id);
    expect((await del(ben, max)).status).toBe(404);
    expect((await detail(max)).grade).not.toBeNull(); // untouched
    expect((await del(anna, await lastHandIn(stu('Ada').id))).status).toBe(404); // no grade (handed in again)
    expect((await del(anna, max)).status).toBe(204);
    expect((await del(anna, max)).status).toBe(404);
    expect((await del(anna, 999999)).status).toBe(404);
    expect((await del(anna, 'abc')).status).toBe(404);
  });
});
