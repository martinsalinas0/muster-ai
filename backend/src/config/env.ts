import { z } from 'zod';
import { resolveTestDatabaseUrl } from './test-db-guard.ts';

export { resolveTestDatabaseUrl };

const nodeEnv = z.enum(['development', 'test', 'production']);

const schema = z.object({
  NODE_ENV: nodeEnv.default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const e = parsed.data;

  let databaseUrl: string;
  if (e.NODE_ENV === 'test') {
    databaseUrl = resolveTestDatabaseUrl(e);
  } else {
    if (!e.DATABASE_URL) throw new Error('Invalid environment configuration:\n  DATABASE_URL: required');
    databaseUrl = e.DATABASE_URL;
  }

  return {
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    isTest: e.NODE_ENV === 'test',
    port: e.PORT,
    databaseUrl,
    jwtAccessSecret: e.JWT_ACCESS_SECRET,
    accessTokenTtlSeconds: e.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: e.REFRESH_TOKEN_TTL_DAYS,
    bcryptCost: e.BCRYPT_COST,
    corsOrigins: e.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    authRateLimitMax: e.AUTH_RATE_LIMIT_MAX,
    authRateLimitWindowMs: e.AUTH_RATE_LIMIT_WINDOW_MS,
    trustProxy: e.TRUST_PROXY,
  } as const;
}

export const env = load();
export type Env = typeof env;
