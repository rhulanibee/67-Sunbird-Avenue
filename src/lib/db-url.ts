import path from "node:path";

/**
 * Resolve DATABASE_URL for the Prisma client and CLI.
 * `file:./dev.db` is resolved relative to the prisma/ directory, matching
 * the semantics of `url = env("DATABASE_URL")` in schema.prisma.
 */
export function resolveDatabaseUrl(raw: string | undefined = process.env.DATABASE_URL): string {
  const value = raw && raw.trim().length > 0 ? raw.trim() : "file:./dev.db";
  if (value.startsWith("file:")) {
    const rel = value.slice("file:".length);
    if (!rel || rel === ":memory:") return value;
    const abs = path.isAbsolute(rel) ? rel : path.join(process.cwd(), "prisma", rel);
    return `file:${abs}`;
  }
  return value;
}

export function isPostgresUrl(url: string): boolean {
  return /^postgres(ql)?:\/\//i.test(url);
}
