import { describe, it, expect, beforeEach } from 'vitest';
import { app } from '../src/app.js';
import { ipBucket } from '../src/lib/http.js';
import { resetRateLimits } from '../src/lib/rate_limit.js';
import { STUDENT_MAX_FAILURES } from '../src/middleware/student_auth.js';
import { useTestDb } from './helpers.js';

useTestDb();

describe('ipBucket', () => {
  it('maps a full IPv6 address to its /64', () => {
    expect(ipBucket('2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:1::/64');
  });

  it('maps a compressed IPv6 address to its /64', () => {
    expect(ipBucket('2001:db8:0:1::5')).toBe('2001:db8:0:1::/64');
    expect(ipBucket('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(ipBucket('::1')).toBe('0:0:0:0::/64');
  });

  it('gives different spellings of the same /64 the same bucket', () => {
    const a = ipBucket('2001:DB8:0:1:0:0:0:1');
    expect(ipBucket('2001:db8:0:1::1')).toBe(a);
    expect(ipBucket('2001:db8:0:1:ffff:ffff:ffff:ffff')).toBe(a);
  });

  it('gives different /64 blocks different buckets', () => {
    expect(ipBucket('2001:db8:0:1::1')).not.toBe(ipBucket('2001:db8:0:2::1'));
  });

  it('keeps IPv4 addresses per address', () => {
    expect(ipBucket('10.0.0.5')).toBe('10.0.0.5');
    expect(ipBucket('10.0.0.6')).toBe('10.0.0.6');
  });

  it('treats IPv4-mapped IPv6 as the plain IPv4 address', () => {
    expect(ipBucket('::ffff:10.0.0.5')).toBe('10.0.0.5');
    expect(ipBucket('::ffff:7f00:1')).toBe('127.0.0.1');
    expect(ipBucket('::FFFF:0a00:0005')).toBe('10.0.0.5');
  });

  it('ignores a zone id', () => {
    expect(ipBucket('fe80::1%eth0')).toBe(ipBucket('fe80::2'));
  });

  it('leaves unparseable input unchanged', () => {
    expect(ipBucket('unknown')).toBe('unknown');
    expect(ipBucket('1:2:3')).toBe('1:2:3');
  });
});

describe('per-/64 student failure limit', () => {
  beforeEach(() => resetRateLimits());

  const attempt = (ip: string) =>
    app.request('/api/student/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ code: 'ABCD-EFGH' }),
    });

  it('shares one budget between addresses of the same /64 but not another /64', async () => {
    for (let i = 0; i < STUDENT_MAX_FAILURES - 1; i++) {
      expect((await attempt(`2001:db8:0:1::${i + 1}`)).status).toBe(401);
    }
    expect((await attempt('2001:db8:0:1:aaaa::9')).status).toBe(429);
    expect((await attempt('2001:db8:0:2::1')).status).toBe(401);
  });
});
