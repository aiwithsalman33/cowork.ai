import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.string().default('info'),
  /** login/signup attempts per IP per minute */
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(5),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY must be 64 hex chars (32 bytes)'),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  PUBLIC_API_URL: z.string().url().default('http://localhost:4000'),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: bool.optional(),
  /** 'true' trusts all proxies; a number = how many proxy hops to trust (Traefik + Next = 2). */
  TRUST_PROXY: z
    .string()
    .default('2')
    .transform((v) => (/^\d+$/.test(v) ? Number(v) : ['true', 'yes'].includes(v.toLowerCase()))),

  QUEUE_ENABLED: bool.default(true),
  /** Postgres connections for the job queue (plus one for LISTEN/NOTIFY); Prisma has its own pool */
  QUEUE_DB_POOL: z.coerce.number().int().min(2).max(20).default(4),
  /**
   * Days to keep high-volume log rows before the daily cleanup deletes them (0 = keep forever).
   * Activity log (Logs page), AI usage records, and flow run step events. Messages are never deleted.
   */
  RETENTION_EVENT_LOG_DAYS: z.coerce.number().int().min(0).default(90),
  RETENTION_USAGE_DAYS: z.coerce.number().int().min(0).default(180),
  RETENTION_FLOW_EVENT_DAYS: z.coerce.number().int().min(0).default(90),
  WORKERS_ENABLED: bool.default(true),
  BAILEYS_ENABLED: bool.default(true),
  /** deterministic fake model instead of real providers (tests, local dev, load tests); never in production */
  LLM_FAKE: bool.default(false),
  /** git sha baked into the image (Dockerfile ARG SENTRY_RELEASE) */
  APP_RELEASE: z.string().default('dev'),
  /** Sentry error tracking for the API; off when empty (read by src/instrument.ts) */
  SENTRY_DSN: z.string().optional(),
  WA_SESSIONS_DIR: z.string().default('./data/wa-sessions'),
  WA_GRAPH_VERSION: z.string().default('v21.0'),

  // Outgoing email (verification + password reset). Gmail: smtp.gmail.com:465 with an App Password.
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_SECURE: bool.default(true),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  /** without SMTP, print emails to the log instead of failing (local docker only) */
  MAIL_LOG_FALLBACK: bool.default(false),

  // Online payments (Dodo Payments). Off until the keys are added and BILLING_ENABLED=true.
  BILLING_ENABLED: bool.default(false),
  /** Dodo Payments → Developer → API Keys */
  DODO_PAYMENTS_API_KEY: z.string().optional(),
  /** Dodo Payments → Developer → Webhooks → signing secret (whsec_…) */
  DODO_PAYMENTS_WEBHOOK_KEY: z
    .string()
    .regex(/^whsec_/, 'DODO_PAYMENTS_WEBHOOK_KEY must start with whsec_')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  DODO_PAYMENTS_ENVIRONMENT: z.enum(['test_mode', 'live_mode']).default('test_mode'),
  /** where Dodo sends the customer back to (on WEB_ORIGIN) */
  DODO_PAYMENTS_RETURN_PATH: z.string().startsWith('/').default('/billing'),

  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
});

export type Env = z.infer<typeof envSchema>;

function load(): Env {
  // accept common alternative names for the mail settings
  const src = { ...process.env };
  src.SMTP_PASS ||= src.SMTP_PASSWORD;
  src.MAIL_FROM ||= src.SMTP_FROM;
  // Gmail app passwords are shown with spaces ("abcd efgh ijkl mnop")
  if (src.SMTP_PASS) src.SMTP_PASS = src.SMTP_PASS.replace(/\s+/g, '');
  const parsed = envSchema.safeParse(src);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const env = load();
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const cookieSecure = env.COOKIE_SECURE ?? env.WEB_ORIGIN.startsWith('https://');
