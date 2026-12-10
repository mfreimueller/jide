import { Hono } from 'hono';
import { getDb } from '../db/connection.js';
import { takePreview } from '../lib/preview.js';

// No login: the one-time token in the path is the credential (see lib/preview.ts).
export const previewRoutes = new Hono();

previewRoutes.get('/:token', async (c) => {
  const payload = await takePreview(getDb(), c.req.param('token'));
  return c.json(payload, 200, { 'Cache-Control': 'no-store' });
});
