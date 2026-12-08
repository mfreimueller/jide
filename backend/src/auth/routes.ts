import { Hono } from 'hono';
import { getDb } from '../db/connection.js';
import { deleteSession, deleteAllSessions, createLoginCore } from './core.js';
import type { LoginProvider } from './provider.js';
import { audit } from '../lib/audit.js';
import { teacherAuth, type TeacherVariables } from '../middleware/teacher_auth.js';

// Mounted at /api/teacher. The `email` provider keeps the original paths (/auth/request-link, /auth/verify);
// every other provider lives under /auth/<id>.
const UNPREFIXED_PROVIDER = 'email';
const RESERVED_IDS = ['providers', 'logout', 'logout-all'];

export function buildTeacherAuthRoutes(providers: LoginProvider[]): Hono<{ Variables: TeacherVariables }> {
  const routes = new Hono<{ Variables: TeacherVariables }>();

  routes.get('/auth/providers', (c) =>
    c.json({ providers: providers.map((p) => ({ id: p.id, label: p.label, kind: p.kind })) })
  );

  routes.post('/auth/logout', teacherAuth, async (c) => {
    await deleteSession(getDb(), c.get('sessionToken'));
    await audit(c, { actorType: 'teacher', actorId: c.get('teacher').id, event: 'teacher.logout' });
    return c.json({ ok: true });
  });

  routes.post('/auth/logout-all', teacherAuth, async (c) => {
    const teacher = c.get('teacher');
    await deleteAllSessions(getDb(), teacher.id);
    await audit(c, { actorType: 'teacher', actorId: teacher.id, event: 'teacher.logout_all' });
    return c.json({ ok: true });
  });

  routes.get('/me', teacherAuth, (c) => c.json({ teacher: c.get('teacher'), expiresAt: c.get('sessionExpiresAt') }));

  for (const provider of providers) {
    if (!/^[a-z0-9-]+$/.test(provider.id) || RESERVED_IDS.includes(provider.id)) {
      throw new Error(`Invalid login provider id "${provider.id}"`);
    }
    const path = provider.id === UNPREFIXED_PROVIDER ? '/auth' : `/auth/${provider.id}`;
    routes.route(path, provider.routes(createLoginCore(provider.id)));
  }
  return routes;
}
