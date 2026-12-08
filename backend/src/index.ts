process.env.TZ = 'UTC';

import { serve } from '@hono/node-server';
import { config, validateConfig } from './config.js';
import { getDb } from './db/connection.js';
import { runMigrations } from './db/migrate.js';

validateConfig();
// Loaded only now: building the routes reads LOGIN_PROVIDERS, which validateConfig() has just checked.
const { app } = await import('./app.js');
await runMigrations(getDb());
const { port } = config();
serve({ fetch: app.fetch, port });
console.log(`jide-backend listening on :${port}`);
