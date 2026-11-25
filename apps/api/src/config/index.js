import { z } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_ROOT = path.resolve(__dirname, '../..');

/**
 * Minimal .env loader (no extra dependency).
 * Reads apps/api/.env if present; process.env always wins.
 */
function loadDotEnv() {
  const file = path.join(API_ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key in process.env) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadDotEnv();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_BASE_URL: z.string().url().default('http://127.0.0.1:3000'),
    APP_ORIGIN: z.string().url().default('http://127.0.0.1:5173'),
    PUBLIC_APP_URL: z.string().url().default('http://127.0.0.1:5173'),
    EMBED_ALLOWED_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    SHADOW_DATABASE_URL: z.string().optional(),
    SESSION_COOKIE_NAME: z.string().default('skm_session'),
    SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
    SESSION_TTL_HOURS: z.coerce.number().int().positive().default(8),
    RATE_LIMIT_PUBLIC_PER_MIN: z.coerce.number().int().positive().default(10),
    RATE_LIMIT_AUTH_PER_MIN: z.coerce.number().int().positive().default(5),
    RATE_LIMIT_ADMIN_PER_MIN: z.coerce.number().int().positive().default(120),
    // App-level login throttle: failed attempts per IP+username per minute.
    AUTH_THROTTLE_MAX: z.coerce.number().int().positive().default(5),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    WEB_DIST_DIR: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.SESSION_SECRET.includes('change-me')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SESSION_SECRET'],
          message: 'SESSION_SECRET must be changed in production',
        });
      }
      if (env.APP_ORIGIN.startsWith('http://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['APP_ORIGIN'],
          message: 'APP_ORIGIN must use https in production',
        });
      }
      if (env.EMBED_ALLOWED_ORIGINS.some((o) => o === '*' || o.includes('*'))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EMBED_ALLOWED_ORIGINS'],
          message: 'wildcard embed origins are not allowed',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // Fail fast at startup; never print secret values.
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
