import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import type { ZodType } from 'zod';
import { config } from '../config.js';
import { AppError } from '../errors.js';

export async function parseJson<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError(400, 'VALIDATION', 'Request body must be valid JSON.');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first?.path.join('.') || 'body';
    throw new AppError(400, 'VALIDATION', `${where}: ${first?.message ?? 'invalid'}`);
  }
  return result.data;
}

// X-Forwarded-For is client-controlled at its left end: every proxy only appends the address it saw.
// With N trusted proxies in front of Node, the entry N from the right is the one our own outermost proxy
// recorded, i.e. the real client. Anything further left may be forged and is ignored.
export function clientIp(c: Context): string {
  const hops = config().trustedProxyHops;
  if (hops > 0) {
    const entries = (c.req.header('x-forwarded-for') ?? '')
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    if (entries.length >= hops) return entries[entries.length - hops]!;
  }
  return socketAddress(c) ?? 'unknown';
}

function socketAddress(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address || undefined;
  } catch {
    return undefined; // no Node socket, e.g. app.request() in tests
  }
}
