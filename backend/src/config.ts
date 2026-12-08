// Number of reverse proxies in front of Node (each appends to X-Forwarded-For). Returns null if invalid.
function parseHops(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return 1; // Uberspace: one nginx
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

const REQUIRED_IN_PRODUCTION = [
  'DATABASE_URL',
  'ALLOWED_ORIGINS',
  'PUBLIC_TEACHER_URL',
  'SMTP_HOST',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
] as const;

// Called once at startup (index.ts). config() itself never throws, it is read on every request.
export function validateConfig(env: NodeJS.ProcessEnv = process.env): void {
  const problems: string[] = [];
  if (env.NODE_ENV === 'production') {
    const missing = REQUIRED_IN_PRODUCTION.filter((k) => !env[k]?.trim());
    if (missing.length) problems.push(`missing required environment variables in production: ${missing.join(', ')}`);
  }
  if (parseHops(env.TRUSTED_PROXY_HOPS) === null) {
    problems.push(`TRUSTED_PROXY_HOPS must be an integer >= 0 (got "${env.TRUSTED_PROXY_HOPS}")`);
  }
  if (problems.length) throw new Error(`Invalid configuration: ${problems.join('; ')}`);
}

// Read lazily so tests can change process.env between files.
export function config() {
  const env = process.env;
  return {
    port: Number(env.PORT ?? 3000),
    trustedProxyHops: parseHops(env.TRUSTED_PROXY_HOPS) ?? 1, // invalid values are rejected by validateConfig()
    databaseUrl: env.DATABASE_URL ?? 'mysql://jide:jide@localhost:3307/jide',
    testAdminUrl: env.TEST_DATABASE_ADMIN_URL ?? 'mysql://root:rootpassword@localhost:3307/mysql',
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    publicTeacherUrl: env.PUBLIC_TEACHER_URL ?? 'http://localhost:5174',
    smtp: {
      host: env.SMTP_HOST ?? '',
      port: Number(env.SMTP_PORT ?? 587),
      user: env.SMTP_USER ?? '',
      pass: env.SMTP_PASS ?? '',
      from: env.SMTP_FROM ?? 'noreply@localhost',
    },
  };
}
