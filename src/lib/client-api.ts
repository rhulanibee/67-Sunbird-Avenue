/**
 * Small fetch wrapper for client components.
 * Parses the JSON body whether the request succeeded or failed and throws a
 * descriptive Error (with `fields` when validation errors are present).
 */

import { authHeaders } from "@/lib/session-client";

export type ApiError = Error & {
  status?: number;
  fields?: Record<string, string>;
  payload?: unknown;
};

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export async function apiFetch<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, {
      credentials: "same-origin",
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...authHeaders(),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    const err: ApiError = new Error("Unable to reach the server. Check your connection and try again.");
    throw err;
  }

  const body = await parseBody(response);

  if (!response.ok) {
    const data = (body ?? {}) as { error?: string; fields?: Record<string, string> };
    const err: ApiError = new Error(data.error || `Request failed (${response.status}). Please try again.`);
    err.status = response.status;
    err.fields = data.fields;
    err.payload = body;
    throw err;
  }

  return body as T;
}

export function jsonBody(value: unknown): BodyInit {
  return JSON.stringify(value);
}
