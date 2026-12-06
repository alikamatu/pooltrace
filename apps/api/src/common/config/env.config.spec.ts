import { describe, expect, it } from 'vitest';
import { parseCorsOrigins, validateEnv } from './env.config';

describe('validateEnv & CORS security', () => {
  it('parses and normalizes comma-separated CORS origins', () => {
    expect(
      parseCorsOrigins('https://pooltrace.app/, https://staging.pooltrace.app '),
    ).toEqual(['https://pooltrace.app', 'https://staging.pooltrace.app']);
  });

  it('allows localhost defaults in development', () => {
    const env = validateEnv({ NODE_ENV: 'development' });
    expect(env.API_PORT).toBe(4000);
    expect(env.ANALYTICS_CACHE_TTL_MS).toBe(30_000);
    expect(env.CORS_ORIGIN).toBe('http://localhost:3000');
  });

  it('rejects wildcard CORS_ORIGIN and default dev DB credentials in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        CORS_ORIGIN: '*',
        DATABASE_URL: 'postgresql://user:strongpass@db.example.com:5432/pooltrace',
      }),
    ).toThrow(/disallowed in production/i);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://pooltrace.app',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5434/pooltrace',
      }),
    ).toThrow(/default local development credentials/i);
  });

  it('accepts properly hardened production configuration', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://pooltrace.app',
      DATABASE_URL: 'postgresql://pooltrace_app:super_secret_pw@db.internal:5432/pooltrace?sslmode=require',
      ENABLE_SWAGGER: 'false',
      ANALYTICS_CACHE_TTL_MS: '45000',
    });
    expect(env.ENABLE_SWAGGER).toBe(false);
    expect(env.ANALYTICS_CACHE_TTL_MS).toBe(45_000);
  });
});
