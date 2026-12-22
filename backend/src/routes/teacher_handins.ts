import { Hono } from 'hono';
import { getDb } from '../db/connection.js';
import { AppError } from '../errors.js';
import { gradeSchema, saveGrade, withdrawGrade } from '../lib/grading.js';
import { handInDetail } from '../lib/handins.js';
import { parseJson } from '../lib/http.js';
import { teacherAuth, type TeacherVariables } from '../middleware/teacher_auth.js';

export const teacherHandInRoutes = new Hono<{ Variables: TeacherVariables }>();
teacherHandInRoutes.use('*', teacherAuth);

function parseHandInId(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new AppError(404, 'NOT_FOUND', 'err.handInNotFound');
  return n;
}

teacherHandInRoutes.get('/:handinId', async (c) => {
  const n = parseHandInId(c.req.param('handinId'));
  return c.json({ handin: await handInDetail(getDb(), c.get('teacher').id, n) });
});

// Grading in the teacher web (M22): same body and checks as PUT /api/v1/handins/:id/grade, last save wins.
teacherHandInRoutes.put('/:handinId/grade', async (c) => {
  const handinId = parseHandInId(c.req.param('handinId'));
  const body = await parseJson(c, gradeSchema);
  const gradedAt = await saveGrade(getDb(), c.get('teacher').id, handinId, body, 'web');
  return c.json({ gradedAt: gradedAt.toISOString() });
});

teacherHandInRoutes.delete('/:handinId/grade', async (c) => {
  await withdrawGrade(getDb(), c.get('teacher').id, parseHandInId(c.req.param('handinId')));
  return c.body(null, 204);
});
