import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { resolveDatabaseUrl, isPostgresUrl } from "@/lib/db-url";

/**
 * PrismaClient singleton.
 *
 * The generated client uses `engineType = "client"` (query compiler in WASM),
 * so it needs a driver adapter:
 *  - SQLite/libSQL (`file:` URLs) → @prisma/adapter-libsql — zero native binaries,
 *    works in sandboxed / serverless environments.
 *  - PostgreSQL (`postgres(ql)://` URLs, e.g. Supabase) → @prisma/adapter-pg.
 */
function createPrismaClient(): PrismaClient {
  const url = resolveDatabaseUrl();

  if (isPostgresUrl(url)) {
    // Lazy require so pg is only loaded for postgres deployments.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PrismaPg } = require("@prisma/adapter-pg") as typeof import("@prisma/adapter-pg");
    const adapter = new PrismaPg({ connectionString: url });
    return new PrismaClient({ adapter, log: ["error", "warn"] });
  }

  const adapter = new PrismaLibSQL({ url });
  return new PrismaClient({ adapter, log: ["error", "warn"] });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export default prisma;
