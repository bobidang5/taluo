/**
 * Vitest global setup.
 *
 * Provides a deterministic, offline environment so unit tests never depend on
 * a real database, a real Anthropic key, or a real Stripe account.
 */

process.env.NODE_ENV ??= "test";
process.env.APP_URL ??= "http://localhost:3000";
process.env.AUTH_SECRET ??= "test-secret-value-that-is-definitely-long-enough";
process.env.DATABASE_URL ??=
  "postgresql://postgres:postgres@127.0.0.1:5433/nova_test?schema=public";
process.env.DEMO_MODE ??= "true";
process.env.LOG_LEVEL ??= "silent";
process.env.FREE_QUESTIONS_PER_DAY ??= "3";
process.env.FREE_READINGS_PER_DAY ??= "3";
