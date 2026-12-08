import { describe, it, expect } from 'vitest';
import { addTeacher } from '../src/lib/teachers.js';
import { useTestDb } from './helpers.js';

const t = useTestDb();

describe('addTeacher', () => {
  it('creates once and normalises the email', async () => {
    const first = await addTeacher(t.current().db, ' Anna@School.EDU ', 'Anna Berger');
    expect(first.created).toBe(true);
    expect(first.teacher.email).toBe('anna@school.edu');
    const second = await addTeacher(t.current().db, 'anna@school.edu', 'Other Name');
    expect(second.created).toBe(false);
    expect(second.teacher.id).toBe(first.teacher.id);
  });

  it('creates the email identity, also for an existing teacher without one', async () => {
    const db = t.current().db;
    const { teacher } = await addTeacher(db, 'ident@school.edu', 'Ida Ent');
    const find = () =>
      db<{ teacherId: number }[]>`
        SELECT teacher_id AS teacherId FROM teacher_identities WHERE provider = 'email' AND subject = 'ident@school.edu'
      `;
    expect((await find()).map((r) => r.teacherId)).toEqual([teacher.id]);

    await db`DELETE FROM teacher_identities WHERE teacher_id = ${teacher.id}`;
    await addTeacher(db, 'IDENT@school.edu', 'Ida Ent');
    await addTeacher(db, 'ident@school.edu', 'Ida Ent');
    expect((await find()).map((r) => r.teacherId)).toEqual([teacher.id]);
  });
});
