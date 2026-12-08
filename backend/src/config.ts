import { KNOWN_PROVIDER_IDS } from './auth/provider_ids.js';

// Number of reverse proxies in front of Node (each appends to X-Forwarded-For). Returns null if invalid.
function parseHops(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return 1; // Uberspace: one nginx
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

const DEFAULT_LOGIN_PROVIDERS = ['email'];

// LOGIN_PROVIDERS: comma-separated provider ids; unset = email. Returns the ids or the problem.
function parseLoginProviders(raw: string | undefined): { ids: string[]; problem?: string } {
  if (raw === undefined) return { ids: DEFAULT_LOGIN_PROVIDERS };
  const ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) return { ids: DEFAULT_LOGIN_PROVIDERS, problem: 'LOGIN_PROVIDERS must name at least one provider' };
  const unknown = ids.filter((id) => !(KNOWN_PROVIDER_IDS as readonly string[]).includes(id));
  if (unknown.length) {
    return {
      ids: DEFAULT_LOGIN_PROVIDERS,
      problem: `LOGIN_PROVIDERS has unknown provider(s): ${unknown.join(', ')} (known: ${KNOWN_PROVIDER_IDS.join(', ')})`,
    };
  }
  if (new Set(ids).size !== ids.length) {
    return { ids: DEFAULT_LOGIN_PROVIDERS, problem: 'LOGIN_PROVIDERS lists a provider twice' };
  }
  return { ids };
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
  const providers = parseLoginProviders(env.LOGIN_PROVIDERS);
  if (providers.problem) problems.push(providers.problem);
  if (problems.length) throw new Error(`Invalid configuration: ${problems.join('; ')}`);
}

// Read lazily so tests can change process.env between files.
export function config() {
  const env = process.env;
  return {
    port: Number(env.PORT ?? 3000),
    trustedProxyHops: parseHops(env.TRUSTED_PROXY_HOPS) ?? 1, // invalid values are rejected by validateConfig()
    loginProviders: parseLoginProviders(env.LOGIN_PROVIDERS).ids, // invalid values are rejected by validateConfig()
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
