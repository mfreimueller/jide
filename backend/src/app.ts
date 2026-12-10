import { Hono, type ErrorHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { AppError } from './errors.js';
import { corsMiddleware } from './middleware/cors.js';
import { langMiddleware } from './middleware/lang.js';
import { translate } from './i18n.js';
import { gradingApiRoutes } from './routes/grading_api.js';
import { exerciseRoutes } from './routes/exercises.js';
import { previewRoutes } from './routes/preview.js';
import { maskPreviewToken } from './lib/preview.js';
import { studentExerciseRoutes } from './routes/student_exercises.js';
import { health } from './routes/health.js';
import { apiKeyRoutes } from './routes/api_keys.js';
import { courseRoutes } from './routes/courses.js';
import { studentHandInRoutes } from './routes/handins.js';
import { teacherHandInRoutes } from './routes/teacher_handins.js';
import { studentRoutes } from './routes/student.js';
import { buildTeacherAuthRoutes } from './auth/routes.js';
import { enabledProviders } from './auth/registry.js';

export const app = new Hono();

app.use('*', langMiddleware);
app.use('/api/*', corsMiddleware);
// The API only serves JSON and file downloads. Cross-Origin-Resource-Policy defaults to same-origin, but the
// teacher app and the student app (other origins, see ALLOWED_ORIGINS) load these responses, so it must be
// cross-origin; who may read them is decided by CORS.
app.use('/api/*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }));

export const MAX_JSON_BYTES = 3 * 1024 * 1024;
const jsonLimit = bodyLimit({
  maxSize: MAX_JSON_BYTES,
  onError: (c) =>
    c.json({ error: 'PAYLOAD_TOO_LARGE', message: translate(c.get('lang'), 'err.payloadTooLarge', { mb: MAX_JSON_BYTES / 1024 / 1024 }) }, 413),
});
// The exercise upload (POST /api/teacher/exercises) has its own, larger limit in its route.
app.use('/api/*', (c, next) =>
  c.req.method === 'POST' && c.req.path === '/api/teacher/exercises' ? next() : jsonLimit(c, next)
);

app.route('/api/health', health);
app.route('/api/teacher', buildTeacherAuthRoutes(enabledProviders()));
app.route('/api/teacher/courses', courseRoutes);
app.route('/api/teacher/exercises', exerciseRoutes);
app.route('/api/teacher/handins', teacherHandInRoutes);
app.route('/api/preview', previewRoutes);
app.route('/api/teacher/api-keys', apiKeyRoutes);
app.route('/api/v1', gradingApiRoutes);
app.route('/api/exercises', studentExerciseRoutes);
app.route('/api/exercises', studentHandInRoutes);
app.route('/api/student', studentRoutes);

app.notFound((c) => c.json({ error: 'NOT_FOUND', message: translate(c.get('lang'), 'err.notFoundRoute') }, 404));

export const handleError: ErrorHandler = (err, c) => {
  if (err instanceof AppError) {
    return c.json({ error: err.code, message: err.localized(c.get('lang') ?? 'de') }, err.status);
  }
  console.error(`${c.req.method} ${maskPreviewToken(c.req.path)}`, err);
  return c.json({ error: 'INTERNAL', message: translate(c.get('lang') ?? 'de', 'err.internal') }, 500);
};
app.onError(handleError);
