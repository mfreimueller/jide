import { translate } from '../i18n.js';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getDb } from '../db/connection.js';
import { AppError } from '../errors.js';
import { buildPackage, documentFromStored, editorDocumentSchema, previewRequestSchema } from '../lib/exercise_editor.js';
import { MAX_UPLOAD_BYTES, validatePackage } from '../lib/exercise_package.js';
import { deleteExercise, exerciseContent, exerciseForTeacher, exerciseUsage, listExercises, saveExercise } from '../lib/exercises.js';
import { parseJson } from '../lib/http.js';
import { createPreviewLink } from '../lib/preview.js';
import { teacherAuth, type TeacherVariables } from '../middleware/teacher_auth.js';

export const exerciseRoutes = new Hono<{ Variables: TeacherVariables }>();
exerciseRoutes.use('*', teacherAuth);

exerciseRoutes.get('/', async (c) => c.json({ exercises: await listExercises(getDb(), c.get('teacher').id) }));

// Raw body (Content-Type: application/zip), not multipart: nothing to parse, and bodyLimit counts the
// stream while it is read, so an oversize upload is cut off before it is buffered.
exerciseRoutes.post(
  '/',
  bodyLimit({
    maxSize: MAX_UPLOAD_BYTES,
    onError: (c) =>
      c.json({ error: 'PAYLOAD_TOO_LARGE', message: translate(c.get('lang'), 'err.uploadTooLarge', { mb: MAX_UPLOAD_BYTES / 1024 / 1024 }) }, 413),
  }),
  async (c) => {
    const body = new Uint8Array(await c.req.arrayBuffer());
    if (body.length === 0) throw new AppError(400, 'INVALID_EXERCISE', 'err.noFileUploaded');
    const pkg = await validatePackage(body);
    const { exercise, replaced } = await saveExercise(getDb(), c.get('teacher').id, pkg);
    return c.json({ exercise, replaced }, replaced ? 200 : 201);
  }
);

exerciseRoutes.get('/:id', async (c) => {
  const { rowId: _rowId, ...exercise } = await exerciseForTeacher(getDb(), c.get('teacher').id, c.req.param('id'));
  return c.json({ exercise });
});

// ---- editor (M21): the teacher web edits an exercise as a document; the backend builds the package ----

// POST /editor is declared before the /:id routes; it can never clash with an exercise id because ids are
// created by this route or by the zip upload, and GET/PUT use the /:id/editor form.
exerciseRoutes.post('/editor', async (c) => {
  const doc = await parseJson(c, editorDocumentSchema);
  const teacherId = c.get('teacher').id;
  const exists = await getDb()<{ id: number }[]>`SELECT id FROM exercises WHERE teacher_id = ${teacherId} AND slug = ${doc.id}`;
  if (exists.length > 0) throw new AppError(409, 'EXERCISE_EXISTS', 'err.exerciseExists', { id: doc.id });
  const { pkg, source } = await buildPackage(doc, null);
  const { exercise } = await saveExercise(getDb(), teacherId, pkg, source);
  return c.json({ exercise, replaced: false }, 201);
});

// Snapshot of the editor state for "In J;DE testen": same package building and validation as a save, nothing is
// stored in `exercises`; the answer is a one-time token for GET /api/preview/:token.
exerciseRoutes.post('/preview', async (c) => {
  const { exerciseId, ...doc } = await parseJson(c, previewRequestSchema);
  const teacherId = c.get('teacher').id;
  const old = exerciseId === undefined ? null : new Uint8Array((await exerciseContent(getDb(), teacherId, exerciseId)).zip); // 404 for other teachers' exercises
  return c.json(await createPreviewLink(getDb(), teacherId, doc, old), 201);
});

exerciseRoutes.get('/:id/editor', async (c) => {
  const { zip, source } = await exerciseContent(getDb(), c.get('teacher').id, c.req.param('id'));
  return c.json(await documentFromStored(new Uint8Array(zip), source));
});

exerciseRoutes.put('/:id/editor', async (c) => {
  const slug = c.req.param('id');
  const teacherId = c.get('teacher').id;
  const doc = await parseJson(c, editorDocumentSchema);
  const { zip } = await exerciseContent(getDb(), teacherId, slug); // 404 for other teachers' exercises, before any other answer
  if (doc.id !== slug) throw new AppError(400, 'INVALID_EXERCISE', 'err.editorIdMismatch', { id: doc.id });
  const { pkg, source } = await buildPackage(doc, new Uint8Array(zip));
  const { exercise } = await saveExercise(getDb(), teacherId, pkg, source);
  return c.json({ exercise, replaced: true });
});

// The ZIP export: the stored student package, never the Musterlösung.
exerciseRoutes.get('/:id/package', async (c) => {
  const slug = c.req.param('id');
  const { zip } = await exerciseContent(getDb(), c.get('teacher').id, slug);
  return c.body(new Uint8Array(zip), 200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${slug}.zip"`,
  });
});

exerciseRoutes.get('/:id/usage', async (c) => c.json(await exerciseUsage(getDb(), c.get('teacher').id, c.req.param('id'))));

exerciseRoutes.delete('/:id', async (c) => {
  await deleteExercise(getDb(), c.get('teacher').id, c.req.param('id'));
  return c.body(null, 204);
});
