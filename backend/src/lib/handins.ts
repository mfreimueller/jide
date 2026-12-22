import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { ExerciseError, parseExerciseConfig, type HandInFile, type TestSummary } from '@jide/shared';
import type { ExerciseKind, GradeSymbol } from '@jide/shared';
import type { SQLInstance } from '../db/sql.js';
import { AppError } from '../errors.js';
import { asKind } from './exercises.js';

export const MAX_HANDIN_FILES = 50;
export const MAX_HANDIN_BYTES = 1024 * 1024;

/** A hand-in is late if the course has a deadline for the exercise and the hand-in came strictly after it. */
export function isLate(submittedAt: Date, deadline: Date | null): boolean {
  return deadline !== null && submittedAt.getTime() > deadline.getTime();
}

// ---- validation ----

/** Paths of the editable files in the stored (normalised) exercise package. */
export function editablePaths(zip: Uint8Array, slug: string): Set<string> {
  const name = `${slug}/exercise.yaml`;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(zip, { filter: (f) => f.name === name });
  } catch {
    throw new AppError(500, 'INTERNAL', 'err.packageBroken');
  }
  const yaml = raw[name];
  if (!yaml) throw new AppError(500, 'INTERNAL', 'err.packageBroken');
  try {
    return new Set(
      parseExerciseConfig(strFromU8(yaml), slug)
        .files.filter((f) => f.editable)
        .map((f) => f.path)
    );
  } catch (e) {
    if (e instanceof ExerciseError) throw new AppError(500, 'INTERNAL', 'err.packageBroken');
    throw e;
  }
}

/** Checks the hand-in files against the editable paths and the size limits. Throws AppErrors. */
export function validateHandInFiles(files: HandInFile[], editable: Set<string>): void {
  if (files.length === 0) throw new AppError(400, 'VALIDATION', 'err.handInNoFiles');
  if (files.length > MAX_HANDIN_FILES) {
    throw new AppError(400, 'TOO_MANY_FILES', 'err.handInTooManyFiles', { max: MAX_HANDIN_FILES });
  }
  const seen = new Set<string>();
  let bytes = 0;
  for (const f of files) {
    if (!editable.has(f.path)) {
      throw new AppError(400, 'INVALID_PATH', 'err.handInBadPath', { path: f.path.slice(0, 100) });
    }
    if (seen.has(f.path)) throw new AppError(400, 'VALIDATION', 'err.handInDuplicate', { path: f.path });
    seen.add(f.path);
    bytes += Buffer.byteLength(f.content, 'utf8');
  }
  if (bytes > MAX_HANDIN_BYTES) {
    throw new AppError(413, 'TOO_LARGE', 'err.handInTooLarge', { mb: MAX_HANDIN_BYTES / 1024 / 1024 });
  }
}

// ---- storage ----

interface ExerciseRef {
  rowId: number;
  version: string;
}

export async function createHandIn(
  db: SQLInstance,
  studentId: number,
  exercise: ExerciseRef,
  files: HandInFile[],
  testSummary: TestSummary | null
): Promise<Date> {
  const submittedAt = new Date(); // server time only
  await db.begin(async (tx) => {
    const res = await tx<{ lastInsertRowid: number }>`
      INSERT INTO handins (student_id, exercise_id, submitted_at, exercise_version, tests_passed, tests_total)
      VALUES (${studentId}, ${exercise.rowId}, ${submittedAt}, ${exercise.version},
              ${testSummary?.passed ?? null}, ${testSummary?.total ?? null})
    `;
    for (const f of files) {
      await tx`INSERT INTO handin_files (handin_id, path, content) VALUES (${res.lastInsertRowid}, ${f.path}, ${f.content})`;
    }
  });
  return submittedAt;
}

/** Row id and version of an exercise that is unlocked for the course, or null. */
export async function unlockedExerciseRef(
  db: SQLInstance,
  courseId: number,
  slug: string
): Promise<(ExerciseRef & { zip: Buffer; deadline: Date | null }) | null> {
  const rows = await db<{ rowId: number; version: string; zip: Buffer; deadline: Date | null }[]>`
    SELECT e.id AS rowId, e.version, e.package AS zip, ce.deadline
    FROM course_exercises ce JOIN exercises e ON e.id = ce.exercise_id
    WHERE ce.course_id = ${courseId} AND ce.unlocked = 1 AND e.slug = ${slug}
  `;
  return rows[0] ?? null;
}

async function filesOf(db: SQLInstance, handinId: number): Promise<HandInFile[]> {
  return db<HandInFile[]>`SELECT path, content FROM handin_files WHERE handin_id = ${handinId} ORDER BY path`;
}

export async function latestForStudent(
  db: SQLInstance,
  studentId: number,
  exerciseRowId: number
): Promise<{ submittedAt: string; files: HandInFile[] } | null> {
  const rows = await db<{ id: number; submittedAt: Date }[]>`
    SELECT id, submitted_at AS submittedAt FROM handins
    WHERE student_id = ${studentId} AND exercise_id = ${exerciseRowId} ORDER BY id DESC LIMIT 1
  `;
  const h = rows[0];
  if (!h) return null;
  return { submittedAt: h.submittedAt.toISOString(), files: await filesOf(db, h.id) };
}

// ---- teacher views ----

export interface MatrixCell {
  handinId: number;
  submittedAt: string;
  late: boolean;
  testSummary: TestSummary | null;
  count: number;
  /** Grade of this (latest) hand-in, or null. */
  grade: { symbol: GradeSymbol; gradedAt: string } | null;
  /** True until the teacher opens this (latest) hand-in. */
  isNew: boolean;
}

export interface Matrix {
  students: { id: number; name: string }[];
  exercises: {
    id: string;
    title: string;
    deadline: string | null;
    /** Students of the course (active) whose hand-in of this exercise is graded. */
    gradedCount: number;
    /** pflicht | uebung | bonus; Pflicht when none is stored. */
    kind: ExerciseKind;
    unlockedAt: string | null;
  }[];
  /** Cells with `isNew` over the whole course (unlocked exercises, active students), also with `?missing=1`. */
  newCount: number;
  /** rows[i] belongs to students[i]; cells[j] to exercises[j]; null = no hand-in. */
  rows: { studentId: number; cells: (MatrixCell | null)[] }[];
}

const summaryOf = (passed: number | null, total: number | null): TestSummary | null =>
  passed === null || total === null ? null : { passed: Number(passed), total: Number(total) };

export async function handInMatrix(db: SQLInstance, courseId: number, onlyMissing: boolean): Promise<Matrix> {
  const exercises = await db<
    { rowId: number; id: string; title: string; deadline: Date | null; kind: string | null; unlockedAt: Date | null }[]
  >`
    SELECT e.id AS rowId, e.slug AS id, e.title, ce.deadline, e.kind, ce.unlocked_at AS unlockedAt
    FROM course_exercises ce JOIN exercises e ON e.id = ce.exercise_id
    WHERE ce.course_id = ${courseId} AND ce.unlocked = 1
    ORDER BY e.title, e.slug
  `;
  const students = await db<{ id: number; name: string }[]>`
    SELECT id, name FROM students WHERE course_id = ${courseId} AND archived_at IS NULL ORDER BY name, id
  `;
  const last = await db<
    { id: number; studentId: number; exerciseId: number; submittedAt: Date; seenAt: Date | null; passed: number | null; total: number | null; cnt: number | string }[]
  >`
    SELECT h.id, h.student_id AS studentId, h.exercise_id AS exerciseId, h.submitted_at AS submittedAt, h.seen_at AS seenAt,
           h.tests_passed AS passed, h.tests_total AS total,
           (SELECT COUNT(*) FROM handins x WHERE x.student_id = h.student_id AND x.exercise_id = h.exercise_id) AS cnt
    FROM handins h
    JOIN students s ON s.id = h.student_id AND s.course_id = ${courseId} AND s.archived_at IS NULL
    WHERE h.id = (SELECT MAX(y.id) FROM handins y WHERE y.student_id = h.student_id AND y.exercise_id = h.exercise_id)
  `;
  const graded = await db<{ handinId: number; exerciseId: number; studentId: number; symbol: GradeSymbol; gradedAt: Date }[]>`
    SELECT g.handin_id AS handinId, g.exercise_id AS exerciseId, g.student_id AS studentId, g.symbol, g.graded_at AS gradedAt
    FROM grades g JOIN students s ON s.id = g.student_id AND s.course_id = ${courseId} AND s.archived_at IS NULL
  `;
  const gradeByHandin = new Map(graded.map((g) => [g.handinId, { symbol: g.symbol, gradedAt: g.gradedAt.toISOString() }]));
  const gradedCount = (exerciseRowId: number) => graded.filter((g) => g.exerciseId === exerciseRowId).length;
  const byKey = new Map(last.map((h) => [`${h.studentId}:${h.exerciseId}`, h]));
  let rows = students.map((s) => ({
    studentId: s.id,
    cells: exercises.map((e): MatrixCell | null => {
      const h = byKey.get(`${s.id}:${e.rowId}`);
      if (!h) return null;
      return {
        handinId: h.id,
        submittedAt: h.submittedAt.toISOString(),
        late: isLate(h.submittedAt, e.deadline),
        testSummary: summaryOf(h.passed, h.total),
        count: Number(h.cnt),
        grade: gradeByHandin.get(h.id) ?? null,
        isNew: h.seenAt === null,
      };
    }),
  }));
  const newCount = rows.reduce((n, r) => n + r.cells.filter((c) => c?.isNew).length, 0);
  if (onlyMissing) rows = rows.filter((r) => r.cells.some((c) => c === null));
  const shown = new Set(rows.map((r) => r.studentId));
  return {
    students: students.filter((s) => shown.has(s.id)),
    exercises: exercises.map((e) => ({
      id: e.id,
      title: e.title,
      deadline: e.deadline ? e.deadline.toISOString() : null,
      gradedCount: gradedCount(e.rowId),
      kind: asKind(e.kind),
      unlockedAt: e.unlockedAt ? e.unlockedAt.toISOString() : null,
    })),
    newCount,
    rows,
  };
}

export interface HandInDetail {
  id: number;
  student: { id: number; name: string };
  exercise: { id: string; title: string; deadline: string | null };
  submittedAt: string;
  late: boolean;
  exerciseVersion: string;
  testSummary: TestSummary | null;
  files: HandInFile[];
  /** All hand-ins of this student for this exercise, newest first. */
  history: { id: number; submittedAt: string; late: boolean; graded: boolean }[];
  /** Grade of this hand-in (only the hand-in the grade belongs to has one), or null. */
  grade: {
    symbol: GradeSymbol;
    comment: string;
    gradedAt: string;
    /** 'api' = saved through the grading API (Gradeflow), 'web' = saved in the teacher web. */
    source: 'api' | 'web';
    lineComments: { path: string; line: number; text: string }[];
  } | null;
  /** True if this is the student's latest hand-in of the exercise (only that one can be graded). */
  canGrade: boolean;
  /** Neighbouring students (by name) in the course who handed in this exercise, with their last hand-in. */
  previous: { studentId: number; handinId: number } | null;
  next: { studentId: number; handinId: number } | null;
}

export async function handInDetail(db: SQLInstance, teacherId: number, handinId: number): Promise<HandInDetail> {
  const rows = await db<
    {
      id: number; studentId: number; studentName: string; courseId: number; exerciseRowId: number; slug: string; title: string;
      submittedAt: Date; version: string; passed: number | null; total: number | null; deadline: Date | null;
    }[]
  >`
    SELECT h.id, s.id AS studentId, s.name AS studentName, s.course_id AS courseId, e.id AS exerciseRowId, e.slug, e.title,
           h.submitted_at AS submittedAt, h.exercise_version AS version, h.tests_passed AS passed, h.tests_total AS total,
           (SELECT ce.deadline FROM course_exercises ce WHERE ce.course_id = s.course_id AND ce.exercise_id = e.id) AS deadline
    FROM handins h
    JOIN students s ON s.id = h.student_id AND s.archived_at IS NULL
    JOIN courses c ON c.id = s.course_id AND c.teacher_id = ${teacherId}
    JOIN exercises e ON e.id = h.exercise_id
    WHERE h.id = ${handinId}
  `;
  const h = rows[0];
  if (!h) throw new AppError(404, 'NOT_FOUND', 'err.handInNotFound');
  // First opening by the teacher: the hand-in is no longer "neu". An earlier time is kept.
  await db`UPDATE handins SET seen_at = ${new Date()} WHERE id = ${h.id} AND seen_at IS NULL`;

  const history = await db<{ id: number; submittedAt: Date }[]>`
    SELECT id, submitted_at AS submittedAt FROM handins
    WHERE student_id = ${h.studentId} AND exercise_id = ${h.exerciseRowId} ORDER BY id DESC
  `;
  const gradeRows = await db<{ id: number; handinId: number; symbol: GradeSymbol; comment: string; source: 'api' | 'web'; gradedAt: Date }[]>`
    SELECT id, handin_id AS handinId, symbol, comment, source, graded_at AS gradedAt FROM grades
    WHERE student_id = ${h.studentId} AND exercise_id = ${h.exerciseRowId}
  `;
  const g = gradeRows[0];
  const lineComments = g
    ? await db<{ path: string; line: number; text: string }[]>`SELECT path, line, text FROM grade_comments WHERE grade_id = ${g.id} ORDER BY id`
    : [];
  // Students with a hand-in for this exercise, in name order, with their last hand-in.
  const handedIn = await db<{ studentId: number; handinId: number }[]>`
    SELECT s.id AS studentId, MAX(x.id) AS handinId
    FROM students s JOIN handins x ON x.student_id = s.id AND x.exercise_id = ${h.exerciseRowId}
    WHERE s.course_id = ${h.courseId} AND s.archived_at IS NULL
    GROUP BY s.id, s.name ORDER BY s.name, s.id
  `;
  const at = handedIn.findIndex((r) => r.studentId === h.studentId);
  const pick = (r: { studentId: number; handinId: number } | undefined) => (r ? { studentId: r.studentId, handinId: Number(r.handinId) } : null);

  return {
    id: h.id,
    student: { id: h.studentId, name: h.studentName },
    exercise: { id: h.slug, title: h.title, deadline: h.deadline ? h.deadline.toISOString() : null },
    submittedAt: h.submittedAt.toISOString(),
    late: isLate(h.submittedAt, h.deadline),
    exerciseVersion: h.version,
    testSummary: summaryOf(h.passed, h.total),
    files: await filesOf(db, h.id),
    history: history.map((x) => ({ id: x.id, submittedAt: x.submittedAt.toISOString(), late: isLate(x.submittedAt, h.deadline), graded: g?.handinId === x.id })),
    grade:
      g && g.handinId === h.id
        ? {
            symbol: g.symbol,
            comment: g.comment,
            gradedAt: g.gradedAt.toISOString(),
            source: g.source,
            lineComments: lineComments.map((l) => ({ path: l.path, line: Number(l.line), text: l.text })),
          }
        : null,
    canGrade: history[0]?.id === h.id,
    previous: at > 0 ? pick(handedIn[at - 1]) : null,
    next: at >= 0 ? pick(handedIn[at + 1]) : null,
  };
}

// ---- zip ----

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A folder name that is valid on Windows (and everywhere else). */
export function safeFolderName(name: string): string {
  let n = name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  n = n.replace(/[. ]+$/, '');
  if (n === '' || /^\.+$/.test(n)) n = 'Schüler';
  if (RESERVED.test(n.split('.')[0]!)) n = `_${n}`;
  return n.slice(0, 80).replace(/[. ]+$/, '');
}

/** Sanitised names; clashes (case-insensitive, as on Windows) get " (2)", " (3)", ... */
export function uniqueFolderNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const base = safeFolderName(name);
    let candidate = base;
    for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${base} (${i})`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Zip of the last hand-in of every student of the course for one exercise; one folder per student. */
export async function lastHandInsZip(db: SQLInstance, courseId: number, exerciseRowId: number): Promise<Uint8Array> {
  const last = await db<{ id: number; name: string }[]>`
    SELECT MAX(h.id) AS id, s.name
    FROM students s JOIN handins h ON h.student_id = s.id AND h.exercise_id = ${exerciseRowId}
    WHERE s.course_id = ${courseId} AND s.archived_at IS NULL
    GROUP BY s.id, s.name ORDER BY s.name, s.id
  `;
  const folders = uniqueFolderNames(last.map((l) => l.name));
  const zippable: Zippable = {};
  for (const [i, l] of last.entries()) {
    for (const f of await filesOf(db, Number(l.id))) zippable[`${folders[i]}/${f.path}`] = strToU8(f.content);
  }
  return zipSync(zippable);
}
