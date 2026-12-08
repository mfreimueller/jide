import { describe, it, expect } from 'vitest';
import { validateConfig } from '../src/config.js';

const full = {
  NODE_ENV: 'production',
  DATABASE_URL: 'mysql://u:p@db/jide',
  ALLOWED_ORIGINS: 'https://x.example',
  PUBLIC_TEACHER_URL: 'https://t.example',
  SMTP_HOST: 'smtp.example',
  SMTP_USER: 'u',
  SMTP_PASS: 'p',
  SMTP_FROM: 'jide@example',
} as NodeJS.ProcessEnv;

describe('validateConfig', () => {
  it('accepts a complete production environment', () => {
    expect(() => validateConfig(full)).not.toThrow();
  });

  it('lists every missing or empty variable in production', () => {
    const env = { ...full, DATABASE_URL: undefined, SMTP_PASS: '  ', SMTP_FROM: '' } as NodeJS.ProcessEnv;
    expect(() => validateConfig(env)).toThrow(/DATABASE_URL, SMTP_PASS, SMTP_FROM/);
  });

  it('keeps dev defaults outside production', () => {
    expect(() => validateConfig({} as NodeJS.ProcessEnv)).not.toThrow();
    expect(() => validateConfig({ NODE_ENV: 'test' } as NodeJS.ProcessEnv)).not.toThrow();
  });

  it('rejects an invalid TRUSTED_PROXY_HOPS', () => {
    for (const bad of ['-1', '1.5', 'abc', '1e2']) {
      expect(() => validateConfig({ TRUSTED_PROXY_HOPS: bad } as NodeJS.ProcessEnv), bad).toThrow(/TRUSTED_PROXY_HOPS/);
    }
    for (const ok of ['0', '1', '3', undefined]) {
      expect(() => validateConfig({ TRUSTED_PROXY_HOPS: ok } as NodeJS.ProcessEnv), String(ok)).not.toThrow();
    }
  });
});
