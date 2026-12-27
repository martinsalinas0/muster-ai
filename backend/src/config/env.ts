import { z } from 'zod';
import { resolveTestDatabaseUrl } from './test-db-guard.ts';

export { resolveTestDatabaseUrl };

const nodeEnv = z.enum(['development', 'test', 'production']);

// A variable left empty in .env counts as not set.
const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

const schema = z.object({
  NODE_ENV: nodeEnv.default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
  CORS_ORIGINS: optionalString,
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  REFRESH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  R2_ACCOUNT_ID: optionalString.pipe(z.string().regex(/^[0-9a-f]{32}$/, 'Must be 32 hex characters').optional()),
  R2_BUCKET_NAME: optionalString.pipe(z.string().regex(/^[a-z0-9-]{3,63}$/, 'Must be a bucket name').optional()),
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  APP_URL: optionalString.pipe(z.url({ protocol: /^https?$/, error: 'Must be an http or https URL' }).optional()),
});

export function loadEnv(vars: NodeJS.ProcessEnv) {
  const parsed = schema.safeParse(vars);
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

  // Logging in and resetting a password depend on these, so production must not
  // start without them.
  const required: (keyof typeof e)[] =
    e.NODE_ENV === 'production'
      ? ['RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL', 'CORS_ORIGINS']
      : e.NODE_ENV === 'development' && e.RESEND_API_KEY
        ? ['EMAIL_FROM']
        : [];
  // Photos are optional, but half a setup is a mistake.
  const r2Keys = ['R2_ACCOUNT_ID', 'R2_BUCKET_NAME', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const;
  if (r2Keys.some((key) => e[key])) required.push(...r2Keys);
  const missing = required.filter((key) => !e[key]);
  if (missing.length > 0) {
    throw new Error(`Invalid environment configuration:\n${missing.map((key) => `  ${key}: required`).join('\n')}`);
  }

  // Reset links carry a secret, and the login cookie is only sent over HTTPS.
  if (e.NODE_ENV === 'production' && !e.APP_URL?.startsWith('https:')) {
    throw new Error('Invalid environment configuration:\n  APP_URL: must be an https URL in production');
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
    corsOrigins: (e.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((o) => o.trim()).filter(Boolean),
    authRateLimitMax: e.AUTH_RATE_LIMIT_MAX,
    refreshRateLimitMax: e.REFRESH_RATE_LIMIT_MAX,
    authRateLimitWindowMs: e.AUTH_RATE_LIMIT_WINDOW_MS,
    trustProxy: e.TRUST_PROXY,
    resendApiKey: e.RESEND_API_KEY,
    emailFrom: e.EMAIL_FROM,
    /** Null when photos are not set up. */
    r2: e.R2_ACCOUNT_ID
      ? {
          accountId: e.R2_ACCOUNT_ID,
          bucket: e.R2_BUCKET_NAME!,
          accessKeyId: e.R2_ACCESS_KEY_ID!,
          secretAccessKey: e.R2_SECRET_ACCESS_KEY!,
        }
      : null,
    /** Address of the frontend, without a trailing slash. */
    appUrl: (e.APP_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
  } as const;
}

export const env = loadEnv(process.env);
export type Env = typeof env;
