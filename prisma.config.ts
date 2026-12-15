import path from "node:path";
import { defineConfig } from "prisma/config";

/**
 * Prisma configuration.
 *
 * The schema engine runs in WASM (`engine: "js"`) through the libSQL driver
 * adapter, so migrate/push work without downloading native binaries — which
 * makes the project portable across sandboxed and offline environments.
 * The runtime PrismaClient uses the same adapter (see src/lib/prisma.ts).
 */
function loadEnv() {
  // Load .env (and .env.local override) for CLI + seed runs.
  try {
    process.loadEnvFile(path.join(process.cwd(), ".env"));
  } catch {
    /* .env is optional */
  }
  try {
    process.loadEnvFile(path.join(process.cwd(), ".env.local"));
  } catch {
    /* .env.local is optional */
  }
}

loadEnv();

function databaseUrl(): string {
  const raw = process.env.DATABASE_URL ?? "file:./dev.db";
  if (raw.startsWith("file:")) {
    // Resolve relative to the prisma/ directory, matching schema.prisma semantics.
    const rel = raw.slice("file:".length);
    const abs = path.isAbsolute(rel) ? rel : path.join(process.cwd(), "prisma", rel);
    return `file:${abs}`;
  }
  return raw;
}

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  experimental: {
    adapter: true,
  },
  migrations: {
    path: path.join("prisma", "migrations"),
    seed: "tsx prisma/seed.ts",
  },
  engine: "js",
  adapter: async () => {
    const { PrismaLibSQL } = await import("@prisma/adapter-libsql");
    return new PrismaLibSQL({ url: databaseUrl() });
  },
});
