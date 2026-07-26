import { z } from "zod";

/**
 * Environment contract.
 *
 * Parsed lazily so that importing this module in a unit test (or during
 * `next build`, which evaluates modules without a full runtime env) never
 * throws before the caller has had a chance to supply values.
 */

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === "boolean" ? v : ["1", "true", "yes", "on"].includes(v.toLowerCase())));

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  /** 32+ byte secret used to sign session cookies and derive token hashes. */
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),

  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-5"),
  ANTHROPIC_MAX_TOKENS: z.coerce.number().int().positive().default(700),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_MONTHLY: z.string().optional(),
  STRIPE_PRICE_YEARLY: z.string().optional(),
  STRIPE_PRICE_TRIAL: z.string().optional(),

  /** Free questions per rolling UTC day for signed-out / free-tier users. */
  FREE_QUESTIONS_PER_DAY: z.coerce.number().int().nonnegative().default(3),
  FREE_READINGS_PER_DAY: z.coerce.number().int().nonnegative().default(3),

  /** Disables outbound Anthropic/Stripe calls and uses deterministic stubs. */
  DEMO_MODE: booleanish.default(false),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

function read(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

/** Validated server environment. Throws on first access if misconfigured. */
export function env(): ServerEnv {
  if (!cached) cached = read();
  return cached;
}

/** Test helper — forces the next `env()` call to re-read `process.env`. */
export function resetEnvCache(): void {
  cached = null;
}

/**
 * True when we should avoid real third-party calls: either explicitly in demo
 * mode, or because no Anthropic key is configured. Demo mode still exercises
 * every code path, it just answers from a local generator.
 */
export function isDemoMode(): boolean {
  try {
    const e = env();
    return e.DEMO_MODE || !e.ANTHROPIC_API_KEY;
  } catch {
    return true;
  }
}

export function isBillingConfigured(): boolean {
  try {
    const e = env();
    return Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_PRICE_MONTHLY && e.STRIPE_PRICE_YEARLY);
  } catch {
    return false;
  }
}
