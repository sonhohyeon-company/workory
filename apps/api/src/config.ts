import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv({ path: path.resolve(process.cwd(), '../../.env'), quiet: true });
loadEnv({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  API_PORT: z.coerce.number().int().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  AUTH_MODE: z.enum(['local', 'supabase']).default('local'),
  AUTH_JWT_SECRET: z.string().min(32, 'AUTH_JWT_SECRET 은 32자 이상이어야 합니다.'),
  AUTH_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_JWT_AUDIENCE: z.string().default('authenticated'),
  AI_PROVIDER: z.enum(['mock', 'anthropic']).default('mock'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-opus-5-5'),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
  ENABLE_SWAGGER: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(overrides: Partial<Record<keyof AppConfig, string>> = {}): AppConfig {
  const parsed = envSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`환경변수 오류:\n${msg}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.AUTH_JWT_SECRET.startsWith('change-me')) {
    throw new Error('운영 환경에서 기본 AUTH_JWT_SECRET 을 사용할 수 없습니다.');
  }
  return parsed.data;
}

export const APP_CONFIG = Symbol('APP_CONFIG');
