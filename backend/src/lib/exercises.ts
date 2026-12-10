import { KINDS, type ExerciseKind, type StudentGrade } from '@jide/shared';
import type { SQLInstance } from '../db/sql.js';
import { sql } from '../db/sql.js';
import { AppError } from '../errors.js';
import type { ValidatedPackage } from './exercise_package.js';
import { gradesOfStudent } from './grading.js';
import { setExerciseGroup } from './groups.js';

export interface ExerciseView {
  id: string; // exercise id from exercise.yaml
  title: string;
  version: string;
  uploadedAt: string;
  size: number;
  /** The exercise has a Musterlösung in the editor; a ZIP upload with the same id clears it. */
  hasSolution: boolean;
}

export interface CourseExerciseView extends ExerciseView {
  unlocked: boolean;
  deadline: string | null;
  /** Group of the course the exercise is in, or null. */
  groupId: number | null;
  /** Students (active) whose hand-in of this exercise is graded in this course. */
  gradedCount: number;
}

interface ExerciseRow {
  id: string;
  title: string;
  version: string;
  uploadedAt: Date;
  size: number;
  hasSolution: number | boolean;
}

interface CourseExerciseRow extends ExerciseRow {
  unlocked: number | null;
  deadline: Date | null;
  groupId: number | null;
  gradedCount: number | string | null;
}

const toView = (r: ExerciseRow): ExerciseView => ({
  id: r.id,
  title: r.title,
  version: r.version,
  uploadedAt: r.uploadedAt.toISOString(),
  size: r.size,
  hasSolution: Boolean(r.hasSolution),
});

const toCourseView = (r: CourseExerciseRow): CourseExerciseView => ({
  ...toView(r),
  unlocked: r.unlocked === 1,
  deadline: r.deadline ? r.deadline.toISOString() : null,
  groupId: r.groupId ?? null,
  gradedCount: Number(r.gradedCount ?? 0),
});

export async function listExercises(db: SQLInstance, teacherId: number): Promise<ExerciseView[]> {
  const rows = await db<ExerciseRow[]>`
    SELECT slug AS id, title, version, uploaded_at AS uploadedAt, size, (source IS NOT NULL) AS hasSolution
    FROM exercises WHERE teacher_id = ${teacherId} ORDER BY title, slug
  `;
  return rows.map(toView);
}

// Another teacher's exercise is a 404 (not 403), like courses.
export async function exerciseForTeacher(db: SQLInstance, teacherId: number, slug: string): Promise<ExerciseView & { rowId: number }> {
  const rows = await db<(ExerciseRow & { rowId: number })[]>`
    SELECT id AS rowId, slug AS id, title, version, uploaded_at AS uploadedAt, size, (source IS NOT NULL) AS hasSolution
    FROM exercises WHERE teacher_id = ${teacherId} AND slug = ${slug}
  `;
  const r = rows[0];
  if (!r) throw new AppError(404, 'NOT_FOUND', 'err.exerciseNotFound');
  return { ...toView(r), rowId: r.rowId };
}

/** The stored package and the teacher-only source (JSON text, null = no Musterlösung) of the teacher's exercise. */
export async function exerciseContent(
  db: SQLInstance,
  teacherId: number,
  slug: string
): Promise<{ zip: Buffer; source: string | null }> {
  const rows = await db<{ zip: Buffer; source: string | null }[]>`
    SELECT package AS zip, source FROM exercises WHERE teacher_id = ${teacherId} AND slug = ${slug}
  `;
  const r = rows[0];
  if (!r) throw new AppError(404, 'NOT_FOUND', 'err.exerciseNotFound');
  return r;
}

export interface ExerciseUsage {
  /** Courses the exercise is unlocked in. */
  courses: { id: number; subject: string; className: string }[];
  /** All hand-ins of the exercise, in every course, archived students included. */
  handInCount: number;
}

/** What a hard delete would take with it (for the confirmation dialog). */
export async function exerciseUsage(db: SQLInstance, teacherId: number, slug: string): Promise<ExerciseUsage> {
  const { rowId } = await exerciseForTeacher(db, teacherId, slug);
  const courses = await db<{ id: number; subject: string; className: string }[]>`
    SELECT c.id, c.subject, c.class_name AS className
    FROM course_exercises ce JOIN courses c ON c.id = ce.course_id
    WHERE ce.exercise_id = ${rowId} AND ce.unlocked = 1
    ORDER BY c.subject, c.class_name, c.id
  `;
  const count = await db<{ n: number | string }[]>`SELECT COUNT(*) AS n FROM handins WHERE exercise_id = ${rowId}`;
  return { courses, handInCount: Number(count[0]!.n) };
}

/** Hard delete; the foreign keys cascade to course links, hand-ins and hand-in files. */
export async function deleteExercise(db: SQLInstance, teacherId: number, slug: string): Promise<void> {
  const res = await db`DELETE FROM exercises WHERE teacher_id = ${teacherId} AND slug = ${slug}`;
  if (!res.affectedRows) throw new AppError(404, 'NOT_FOUND', 'err.exerciseNotFound');
}

/**
 * Inserts the exercise, or replaces the package of the teacher's exercise with the same id (unlocks stay).
 * `source` is the teacher-only Musterlösung (JSON text) and is always written, so a plain zip upload (default
 * null) clears a stale one.
 */
export async function saveExercise(
  db: SQLInstance,
  teacherId: number,
  pkg: ValidatedPackage,
  source: string | null = null
): Promise<{ exercise: ExerciseView; replaced: boolean }> {
  if (pkg.id.length > 100) throw new AppError(400, 'INVALID_EXERCISE', 'err.exerciseIdTooLong');
  if (pkg.title.length > 255) throw new AppError(400, 'INVALID_EXERCISE', 'err.exerciseTitleTooLong');
  const existing = await db<{ id: number }[]>`SELECT id FROM exercises WHERE teacher_id = ${teacherId} AND slug = ${pkg.id}`;
  const now = new Date();
  const data = Buffer.from(pkg.zip);
  await db`
    INSERT INTO exercises (teacher_id, slug, title, kind, version, size, package, source, uploaded_at)
    VALUES (${teacherId}, ${pkg.id}, ${pkg.title}, ${pkg.kind}, ${pkg.version}, ${data.length}, ${data}, ${source}, ${now})
    ON DUPLICATE KEY UPDATE title = VALUES(title), kind = VALUES(kind), version = VALUES(version), size = VALUES(size),
                            package = VALUES(package), source = VALUES(source), uploaded_at = VALUES(uploaded_at)
  `;
  const { rowId: _rowId, ...exercise } = await exerciseForTeacher(db, teacherId, pkg.id);
  return { exercise, replaced: existing.length > 0 };
}

/** All of the teacher's exercises with unlock state and deadline for one course. */
export async function listForCourse(db: SQLInstance, teacherId: number, courseId: number): Promise<CourseExerciseView[]> {
  const rows = await db<CourseExerciseRow[]>`
    SELECT e.slug AS id, e.title, e.version, e.uploaded_at AS uploadedAt, e.size, (e.source IS NOT NULL) AS hasSolution, ce.unlocked, ce.deadline,
           ce.group_id AS groupId,
           (SELECT COUNT(*) FROM grades gr JOIN students st ON st.id = gr.student_id
            WHERE gr.exercise_id = e.id AND st.course_id = ${courseId} AND st.archived_at IS NULL) AS gradedCount
    FROM exercises e
    LEFT JOIN course_exercises ce ON ce.exercise_id = e.id AND ce.course_id = ${courseId}
    LEFT JOIN exercise_groups g ON g.id = ce.group_id
    WHERE e.teacher_id = ${teacherId}
    ORDER BY g.id IS NULL, g.name, g.id, e.title, e.slug
  `;
  return rows.map(toCourseView);
}

export interface CourseExerciseChange {
  unlocked?: boolean;
  deadline?: Date | null;
  /** Group of the course; null takes the exercise out of its group. */
  groupId?: number | null;
}

export async function updateForCourse(
  db: SQLInstance,
  teacherId: number,
  courseId: number,
  slug: string,
  change: CourseExerciseChange
): Promise<CourseExerciseView> {
  const { rowId } = await exerciseForTeacher(db, teacherId, slug);
  await db`INSERT IGNORE INTO course_exercises (course_id, exercise_id, unlocked, deadline) VALUES (${courseId}, ${rowId}, 0, NULL)`;
  if (change.groupId !== undefined) await setExerciseGroup(db, teacherId, courseId, slug, change.groupId);
  const set: Record<string, unknown> = {};
  if (change.unlocked !== undefined) set.unlocked = change.unlocked ? 1 : 0;
  if (change.deadline !== undefined) set.deadline = change.deadline;
  if (Object.keys(set).length > 0) {
    await db`UPDATE course_exercises SET ${sql(set)} WHERE course_id = ${courseId} AND exercise_id = ${rowId}`;
  }
  // First unlock only: hiding and unlocking again keeps the original date.
  if (change.unlocked) {
    await db`UPDATE course_exercises SET unlocked_at = COALESCE(unlocked_at, ${new Date()}) WHERE course_id = ${courseId} AND exercise_id = ${rowId}`;
  }
  const all = await listForCourse(db, teacherId, courseId);
  return all.find((e) => e.id === slug)!;
}

// ---- student side ----

export interface StudentExerciseRow {
  id: string;
  title: string;
  version: string;
  deadline: string | null;
  groupId: number | null;
  /** pflicht | uebung | bonus; Pflicht when none is stored (no kind in the yaml, or uploaded before it existed). */
  kind: ExerciseKind;
  /** Set once the exercise is graded (it is then locked for hand-ins). */
  grade: StudentGrade | null;
}

/** Stored `kind` to the API value: NULL (and anything unknown) is Pflicht. */
export function asKind(stored: string | null): ExerciseKind {
  return (KINDS as readonly string[]).includes(stored ?? '') ? (stored as ExerciseKind) : 'pflicht';
}

export async function unlockedForCourse(db: SQLInstance, courseId: number, studentId: number): Promise<StudentExerciseRow[]> {
  const rows = await db<
    { rowId: number; id: string; title: string; version: string; deadline: Date | null; groupId: number | null; kind: string | null }[]
  >`
    SELECT e.id AS rowId, e.slug AS id, e.title, e.version, ce.deadline, ce.group_id AS groupId, e.kind
    FROM course_exercises ce JOIN exercises e ON e.id = ce.exercise_id
    WHERE ce.course_id = ${courseId} AND ce.unlocked = 1
    ORDER BY ce.unlocked_at IS NULL, ce.unlocked_at DESC, e.title, e.slug
  `;
  const grades = await gradesOfStudent(db, studentId);
  return rows.map(({ rowId, kind, ...r }) => ({ ...r, kind: asKind(kind), deadline: r.deadline ? r.deadline.toISOString() : null, grade: grades.get(rowId) ?? null }));
}

export async function unlockedVersion(db: SQLInstance, courseId: number, slug: string): Promise<string | null> {
  const rows = await db<{ version: string }[]>`
    SELECT e.version FROM course_exercises ce JOIN exercises e ON e.id = ce.exercise_id
    WHERE ce.course_id = ${courseId} AND ce.unlocked = 1 AND e.slug = ${slug}
  `;
  return rows[0]?.version ?? null;
}

/** The package bytes, only if the exercise is unlocked for the course. */
export async function unlockedPackage(db: SQLInstance, courseId: number, slug: string): Promise<{ version: string; zip: Buffer } | null> {
  const rows = await db<{ version: string; zip: Buffer }[]>`
    SELECT e.version, e.package AS zip
    FROM course_exercises ce JOIN exercises e ON e.id = ce.exercise_id
    WHERE ce.course_id = ${courseId} AND ce.unlocked = 1 AND e.slug = ${slug}
  `;
  return rows[0] ?? null;
}
