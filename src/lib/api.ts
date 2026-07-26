import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { logger } from "./logger";

/**
 * Uniform JSON envelope for every route handler.
 *
 *   success: { ok: true, data: T }
 *   failure: { ok: false, error: { code, message, details? } }
 */

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = {
  ok: false;
  error: { code: ApiErrorCode; message: string; details?: unknown };
};
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export const API_ERROR_CODES = [
  "bad_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "conflict",
  "quota_exceeded",
  "rate_limited",
  "upstream_unavailable",
  "not_configured",
  "internal",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  quota_exceeded: 402,
  rate_limited: 429,
  upstream_unavailable: 503,
  not_configured: 501,
  internal: 500,
};

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
  }

  static badRequest(message = "Invalid request", details?: unknown) {
    return new ApiError("bad_request", message, details);
  }
  static unauthorized(message = "Sign in to continue") {
    return new ApiError("unauthorized", message);
  }
  static forbidden(message = "Not allowed") {
    return new ApiError("forbidden", message);
  }
  static notFound(message = "Not found") {
    return new ApiError("not_found", message);
  }
  static conflict(message = "Already exists") {
    return new ApiError("conflict", message);
  }
  static quota(message = "You've used your free questions for today", details?: unknown) {
    return new ApiError("quota_exceeded", message, details);
  }
  static rateLimited(message = "Slow down a moment", details?: unknown) {
    return new ApiError("rate_limited", message, details);
  }
  static notConfigured(message = "This feature is not configured on the server") {
    return new ApiError("not_configured", message);
  }
}

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ ok: true as const, data }, init);
}

export function fail(
  code: ApiErrorCode,
  message: string,
  details?: unknown,
): NextResponse<ApiFailure> {
  return NextResponse.json(
    { ok: false as const, error: { code, message, ...(details ? { details } : {}) } },
    { status: STATUS[code] },
  );
}

/** Converts any thrown value into the standard failure envelope. */
export function toErrorResponse(err: unknown, context?: string): NextResponse<ApiFailure> {
  if (err instanceof ApiError) {
    if (err.code === "internal") logger.error("api.error", { context, code: err.code, message: err.message });
    else logger.debug("api.handled", { context, code: err.code });
    return fail(err.code, err.message, err.details);
  }
  if (err instanceof ZodError) {
    return fail("bad_request", "Some fields need another look", flattenZod(err));
  }
  logger.error("api.unhandled", {
    context,
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack?.split("\n").slice(0, 4).join("\n") : undefined,
  });
  return fail("internal", "Something went wrong on our side");
}

export function flattenZod(err: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/** Wraps a route handler so thrown ApiErrors become clean JSON responses. */
export function handler<Args extends unknown[]>(
  name: string,
  fn: (...args: Args) => Promise<NextResponse>,
): (...args: Args) => Promise<NextResponse> {
  return async (...args: Args) => {
    try {
      return await fn(...args);
    } catch (err) {
      return toErrorResponse(err, name);
    }
  };
}

/** Parses and validates a JSON body, throwing ApiError on failure. */
export async function parseJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw ApiError.badRequest("Expected a JSON body");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw ApiError.badRequest("Some fields need another look", flattenZod(parsed.error));
  }
  return parsed.data;
}

/** Parses and validates URL search params. */
export function parseQuery<T>(req: Request, schema: ZodType<T>): T {
  const url = new URL(req.url);
  const raw: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    raw[k] = v;
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw ApiError.badRequest("Invalid query parameters", flattenZod(parsed.error));
  }
  return parsed.data;
}
