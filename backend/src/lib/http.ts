import { isIPv4, isIPv6 } from 'node:net';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import { z, type ZodType } from 'zod';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { translateSchemaMessage } from '../i18n.js';

export async function parseJson<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError(400, 'VALIDATION', 'err.invalidJson');
  }
  // zod's own messages (those not set in the schema) follow the request language. Both the parse and reading the
  // message are synchronous, so switching the global locale around them cannot leak into another request.
  const lang = c.get('lang') ?? 'de';
  z.config(lang === 'en' ? z.locales.en() : z.locales.de());
  try {
    const result = schema.safeParse(raw);
    if (!result.success) {
      const first = result.error.issues[0];
      const where = first?.path.join('.') || 'body';
      throw AppError.raw(400, 'VALIDATION', `${where}: ${translateSchemaMessage(lang, first?.message ?? 'invalid')}`);
    }
    return result.data;
  } finally {
    z.config(z.locales.en());
  }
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

// Rate-limit bucket for an address. A home connection usually gets a whole IPv6 /64, so limits are keyed by
// that prefix (canonical lowercase form); IPv4 and IPv4-mapped IPv6 stay per address; unparseable input is unchanged.
export function ipBucket(ip: string): string {
  const addr = ip.split('%')[0]!; // strip zone id
  if (!isIPv6(addr)) return ip;
  const groups = expandIpv6(addr);
  if (!groups) return ip;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    const [hi, lo] = [groups[6]!, groups[7]!];
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`;
}

export function rateLimitKey(c: Context): string {
  return ipBucket(clientIp(c));
}

// Eight 16-bit groups of a valid IPv6 address (handles `::` and an embedded dotted IPv4 tail).
function expandIpv6(addr: string): number[] | undefined {
  let text = addr;
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (isIPv4(tail)) {
    const p = tail.split('.').map(Number);
    text = `${text.slice(0, lastColon + 1)}${((p[0]! << 8) | p[1]!).toString(16)}:${((p[2]! << 8) | p[3]!).toString(16)}`;
  }
  const [head = '', rest, extra] = text.split('::');
  if (extra !== undefined) return undefined;
  const h = head ? head.split(':') : [];
  const r = rest ? rest.split(':') : [];
  const fill = rest === undefined ? 0 : 8 - h.length - r.length;
  if (fill < 0 || (rest === undefined && h.length !== 8)) return undefined;
  const all = [...h, ...Array<string>(fill).fill('0'), ...r].map((g) => parseInt(g, 16));
  return all.length === 8 && all.every((g) => Number.isInteger(g)) ? all : undefined;
}

function socketAddress(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address || undefined;
  } catch {
    return undefined; // no Node socket, e.g. app.request() in tests
  }
}
