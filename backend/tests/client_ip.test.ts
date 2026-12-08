import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { app } from '../src/app.js';
import { clientIp } from '../src/lib/http.js';
import { resetRateLimits } from '../src/lib/rate_limit.js';
import { STUDENT_MAX_FAILURES } from '../src/middleware/student_auth.js';
import { useTestDb } from './helpers.js';

useTestDb();

const probe = new Hono();
probe.get('/ip', (c) => c.text(clientIp(c)));
const ipFor = async (xff?: string) =>
  (await probe.request('/ip', { headers: xff === undefined ? {} : { 'x-forwarded-for': xff } })).text();

const saved = process.env.TRUSTED_PROXY_HOPS;
beforeEach(() => {
  resetRateLimits();
  delete process.env.TRUSTED_PROXY_HOPS;
});
afterEach(() => {
  if (saved === undefined) delete process.env.TRUSTED_PROXY_HOPS;
  else process.env.TRUSTED_PROXY_HOPS = saved;
});

describe('clientIp', () => {
  it('uses the single entry with the default of one proxy', async () => {
    expect(await ipFor('10.9.9.9')).toBe('10.9.9.9');
  });

  it('ignores spoofed entries to the left of the proxy-appended one', async () => {
    expect(await ipFor('1.2.3.4, 10.0.0.5')).toBe('10.0.0.5');
  });

  it('falls back to unknown without a header and without a socket', async () => {
    expect(await ipFor()).toBe('unknown');
  });

  it('with hops=0 ignores the header', async () => {
    process.env.TRUSTED_PROXY_HOPS = '0';
    expect(await ipFor('10.0.0.5')).toBe('unknown');
  });

  it('with hops=2 skips two entries from the right', async () => {
    process.env.TRUSTED_PROXY_HOPS = '2';
    expect(await ipFor('6.6.6.6, 10.0.0.5, 172.16.0.1')).toBe('10.0.0.5');
  });

  it('uses the socket address when the header has fewer entries than hops', async () => {
    process.env.TRUSTED_PROXY_HOPS = '2';
    expect(await ipFor('10.0.0.5')).toBe('unknown'); // no socket in app.request()
  });

  it('rotating spoofed first entries does not escape the student failure limit', async () => {
    const attempt = (spoof: string) =>
      app.request('/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `${spoof}, 10.0.0.5` },
        body: JSON.stringify({ code: 'ABCD-EFGH' }),
      });
    for (let i = 0; i < STUDENT_MAX_FAILURES - 1; i++) expect((await attempt(`1.1.1.${i}`)).status).toBe(401);
    expect((await attempt('2.2.2.2')).status).toBe(429);
  });
});
