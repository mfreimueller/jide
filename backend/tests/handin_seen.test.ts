import { beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { app } from '../src/app.js';
import { createSession } from '../src/auth/core.js';
import { runMigrations } from '../src/db/migrate.js';
import { signedInTeacher, useTestDb, type TestTeacher } from './helpers.js';

const t = useTestDb();
const json = async (res: Response) => (await res.json()) as any;

const pkg = (id: string) =>
  zipSync({
    'exercise.yaml': strToU8(`id: ${id}\ntitle: Aufgabe ${id}\nfiles:\n  - path: Main.java\nmainFile: Main.java\n`),
    'aufgabe.md': strToU8('# x'),
    'files/Main.java': strToU8('class Main {}'),
  });

let anna: TestTeacher;
let ben: TestTeacher;
let courseId: number;
let students: { id: number; name: string; code: string }[];
const stu = (name: string) => students.find((s) => s.name === name)!;
const hand = (code: string, ex: string, content = 'class Main {}') =>
  app.request(`/api/exercises/${ex}/handins`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: [{ path: 'Main.java', content }], testSummary: null }),
  });
const matrix = async (query = '') => json(await anna.call('GET', `/api/teacher/courses/${courseId}/handins${query}`));
async function cell(studentId: number, exId: string, query = '') {
  const m = await matrix(query);
  const j = m.exercises.findIndex((e: any) => e.id === exId);
  const i = m.students.findIndex((s: any) => s.id === studentId);
  return m.rows[i].cells[j];
}
const seenAt = async (handinId: number) =>
  (await t.current().db<{ s: Date | null }[]>`SELECT seen_at AS s FROM handins WHERE id = ${handinId}`)[0]!.s;

beforeAll(async () => {
  const db = t.current().db;
  anna = await signedInTeacher(db, 'anna@school.edu', 'Anna');
  ben = await signedInTeacher(db, 'ben@school.edu', 'Ben');
  const { token } = await createSession(db, anna.id);
  for (const id of ['ex-a', 'ex-b']) {
    const res = await app.request('/api/teacher/exercises', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
      body: pkg(id) as RequestInit['body'],
    });
    expect(res.status).toBe(201);
  }
  courseId = (await json(await anna.call('POST', '/api/teacher/courses', { subject: 'POS', className: '3AHIF' }))).course.id;
  students = (await json(await anna.call('POST', `/api/teacher/courses/${courseId}/students`, { names: 'Ada\nMax\nZoe' }))).students;
  for (const ex of ['ex-a', 'ex-b']) await anna.call('PUT', `/api/teacher/courses/${courseId}/exercises/${ex}`, { unlocked: true });
});

describe('neu hand-ins', () => {
  it('without hand-ins newCount is 0', async () => {
    expect((await matrix()).newCount).toBe(0);
  });

  it('a new hand-in is isNew and counted', async () => {
    expect((await hand(stu('Ada').code, 'ex-a')).status).toBe(201);
    expect((await hand(stu('Max').code, 'ex-a')).status).toBe(201);
    expect((await cell(stu('Ada').id, 'ex-a')).isNew).toBe(true);
    expect((await matrix()).newCount).toBe(2);
  });

  it('opening the detail clears isNew, keeps the first seen time, and only for that hand-in', async () => {
    const id = (await cell(stu('Ada').id, 'ex-a')).handinId;
    expect(await seenAt(id)).toBeNull();
    expect((await anna.call('GET', `/api/teacher/handins/${id}`)).status).toBe(200);
    const first = await seenAt(id);
    expect(first).not.toBeNull();
    expect((await cell(stu('Ada').id, 'ex-a')).isNew).toBe(false);
    expect((await cell(stu('Max').id, 'ex-a')).isNew).toBe(true);
    expect((await matrix()).newCount).toBe(1);

    await anna.call('GET', `/api/teacher/handins/${id}`);
    expect(await seenAt(id)).toEqual(first);
    expect((await cell(stu('Ada').id, 'ex-a')).isNew).toBe(false);
    expect((await matrix()).newCount).toBe(1);
  });

  it('a failing detail request (other teacher, unknown id) does not mark the hand-in seen', async () => {
    const id = (await cell(stu('Max').id, 'ex-a')).handinId;
    expect((await ben.call('GET', `/api/teacher/handins/${id}`)).status).toBe(404);
    expect((await anna.call('GET', '/api/teacher/handins/999999')).status).toBe(404);
    expect(await seenAt(id)).toBeNull();
  });

  it('a newer hand-in of the same student is neu again', async () => {
    expect((await hand(stu('Ada').code, 'ex-a', 'class Main { int x; }')).status).toBe(201);
    const c = await cell(stu('Ada').id, 'ex-a');
    expect(c.isNew).toBe(true);
    expect(c.count).toBe(2);
    expect((await matrix()).newCount).toBe(2);
  });

  it('?missing=1 keeps the course-wide newCount', async () => {
    const all = await matrix();
    const missing = await matrix('?missing=1');
    expect(missing.newCount).toBe(all.newCount);
    expect(missing.newCount).toBe(2);
  });

  it('hand-ins of an archived student are not counted', async () => {
    expect((await hand(stu('Zoe').code, 'ex-b')).status).toBe(201);
    expect((await matrix()).newCount).toBe(3);
    expect((await anna.call('DELETE', `/api/teacher/courses/${courseId}/students/${stu('Zoe').id}`)).status).toBeLessThan(300);
    expect((await matrix()).newCount).toBe(2);
  });

  it('migration 0016 marks existing hand-ins as seen', async () => {
    const db = t.current().db;
    await db.unsafe('ALTER TABLE handins DROP COLUMN seen_at');
    await db.unsafe('DROP TABLE preview_links');
    await db.unsafe('ALTER TABLE grades DROP COLUMN source');
    await db.unsafe('ALTER TABLE exercises DROP COLUMN source');
    await db`DELETE FROM schema_migrations WHERE version >= 16`;
    await runMigrations(db);
    const rows = await db<{ n: number }[]>`SELECT COUNT(*) AS n FROM handins WHERE seen_at IS NULL`;
    expect(Number(rows[0]?.n)).toBe(0);
    const total = await db<{ n: number }[]>`SELECT COUNT(*) AS n FROM handins`;
    expect(Number(total[0]?.n)).toBeGreaterThan(0);
    expect((await matrix()).newCount).toBe(0);
  });
});
