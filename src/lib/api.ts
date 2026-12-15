import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth";
import { firstIssue } from "@/lib/validation";

export type ApiErrorBody = { error: string; fields?: Record<string, string> };

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error: message, ...(extra ?? {}) } satisfies ApiErrorBody & Record<string, unknown>, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export class HttpError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(message: string, status = 400, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError("Invalid request body — expected JSON.", 400);
  }
}

/** Wrap a route handler with consistent error → JSON mapping. */
export async function handleRoute(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof AuthError) return fail(error.message, error.status);
    if (error instanceof HttpError) return fail(error.message, error.status, error.fields ? { fields: error.fields } : undefined);
    if (error instanceof ZodError) return fail(firstIssue(error), 422);
    console.error("[api] Unhandled error:", error);
    const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
    return fail(message, 500);
  }
}

export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}
