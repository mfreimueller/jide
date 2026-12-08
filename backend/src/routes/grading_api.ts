import { Hono } from 'hono';
import { z } from 'zod';
import { EXERCISE_PACKAGE_CONTENT_TYPE, GRADE_SYMBOLS } from '@jide/shared';
import { getDb } from '../db/connection.js';
import { AppError } from '../errors.js';
import { saveGrade, v1Courses, v1CourseOrThrow, v1Exercises, v1HandIns, v1Package } from '../lib/grading.js';
import { parseJson } from '../lib/http.js';
import { apiKeyAuth, type ApiKeyVariables } from '../middleware/api_key_auth.js';

// Grading API for grader (SPEC §5). Every route is scoped to the courses of the key's owner.
export const gradingApiRoutes = new Hono<{ Variables: ApiKeyVariables }>();
gradingApiRoutes.use('*', apiKeyAuth);

function parseId(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new AppError(404, 'NOT_FOUND', 'err.notFound');
  return n;
}

gradingApiRoutes.get('/courses', async (c) => c.json(await v1Courses(getDb(), c.get('teacherId'))));

gradingApiRoutes.get('/courses/:courseId/exercises', async (c) => {
  const db = getDb();
  const courseId = parseId(c.req.param('courseId'));
  await v1CourseOrThrow(db, c.get('teacherId'), courseId);
  return c.json(await v1Exercises(db, courseId));
});

gradingApiRoutes.get('/exercises/:exerciseId/package', async (c) => {
  const pkg = await v1Package(getDb(), c.get('teacherId'), parseId(c.req.param('exerciseId')));
  if (!pkg) throw new AppError(404, 'NOT_FOUND', 'err.exerciseNotFound');
  return c.body(new Uint8Array(pkg.zip), 200, {
    ETag: `"${pkg.version}"`,
    'Cache-Control': 'private, no-cache',
    'Content-Type': EXERCISE_PACKAGE_CONTENT_TYPE,
    'Content-Disposition': `attachment; filename="${pkg.slug}.zip"`,
  });
});

gradingApiRoutes.get('/courses/:courseId/exercises/:exerciseId/handins', async (c) => {
  const db = getDb();
  const courseId = parseId(c.req.param('courseId'));
  const exerciseId = parseId(c.req.param('exerciseId'));
  await v1CourseOrThrow(db, c.get('teacherId'), courseId);
  const rows = await db<{ deadline: Date | null }[]>`
    SELECT deadline FROM course_exercises WHERE course_id = ${courseId} AND exercise_id = ${exerciseId} AND unlocked = 1
  `;
  if (!rows[0]) throw new AppError(404, 'NOT_FOUND', 'err.exerciseNotFound');
  return c.json(await v1HandIns(db, courseId, exerciseId, rows[0].deadline));
});

const gradeSchema = z.object({
  symbol: z.enum(GRADE_SYMBOLS, { message: 'symbol muss PLUS, PLUS_WELLE, WELLE, MINUS_WELLE oder MINUS sein.' }),
  comment: z.string({ message: 'commentText' }).max(2000, 'commentTooLong'),
  lineComments: z
    .array(
      z.object({
        path: z.string({ message: 'pathText' }).max(255, 'pathTooLong'),
        line: z.number({ message: 'lineNumber' }).int('lineInt').min(1, 'lineMin').max(1_000_000, 'lineTooBig'),
        text: z.string({ message: 'textText' }).min(1, 'lineCommentEmpty').max(1000, 'lineCommentTooLong'),
      }),
      { message: 'lineComments muss eine Liste sein.' }
    )
    .max(200, 'lineCommentsTooMany'),
});

gradingApiRoutes.put('/handins/:handinId/grade', async (c) => {
  const handinId = parseId(c.req.param('handinId'));
  const body = await parseJson(c, gradeSchema);
  const gradedAt = await saveGrade(getDb(), c.get('teacherId'), handinId, body);
  return c.json({ gradedAt: gradedAt.toISOString() });
});
