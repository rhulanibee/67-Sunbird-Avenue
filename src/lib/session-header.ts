/**
 * Shared helper for reading the session token from an Authorization header.
 *
 * Pure and dependency-free so it can be used from both the Edge middleware
 * and Node server code (and unit tests).
 */

export function extractBearerToken(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(headerValue);
  return match && match[1] ? match[1] : null;
}
