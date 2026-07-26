import type { ApiResult } from "@/lib/api";

/**
 * Browser-side API client. Unwraps the `{ ok, data | error }` envelope so
 * callers work with plain values and `try/catch`.
 *
 * Deliberately free of server imports so it can be pulled into any
 * `"use client"` component.
 */

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }

  get isQuota(): boolean {
    return this.code === "quota_exceeded";
  }
  get isAuth(): boolean {
    return this.code === "unauthorized";
  }
  get isRateLimited(): boolean {
    return this.code === "rate_limited";
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch (cause) {
    throw new ApiClientError(
      "Couldn't reach the server. Check your connection?",
      "network",
      0,
      cause,
    );
  }

  let payload: ApiResult<T> | null = null;
  try {
    payload = (await res.json()) as ApiResult<T>;
  } catch {
    // Fall through — a non-JSON body is handled below.
  }

  if (!payload) {
    throw new ApiClientError(
      res.ok ? "Unexpected response from the server" : `Request failed (${res.status})`,
      "internal",
      res.status,
    );
  }

  if (!payload.ok) {
    throw new ApiClientError(
      payload.error.message,
      payload.error.code,
      res.status,
      payload.error.details,
    );
  }

  return payload.data;
}

export function apiGet<T>(path: string, init?: RequestInit): Promise<T> {
  return request<T>(path, { method: "GET", ...init });
}

export function apiSend<T>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  init?: RequestInit,
): Promise<T> {
  return request<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...init,
  });
}
