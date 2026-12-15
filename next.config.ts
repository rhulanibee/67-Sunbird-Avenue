import type { NextConfig } from "next";

const devOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: [
    "@prisma/client",
    "@prisma/adapter-libsql",
    "@prisma/adapter-pg",
    "@libsql/client",
    "libsql",
    "pg",
    "nodemailer",
    "bcryptjs",
  ],
  eslint: { ignoreDuringBuilds: true },
  // Allow sandbox preview hosts to load dev assets (Next.js 15 dev-origin checks).
  experimental: {
    // Pre-bundle large barrel packages so dev routes compile much faster on first visit.
    optimizePackageImports: ["lucide-react"],
  },
  allowedDevOrigins: [
    "*.e2b.app",
    "*.arena.ai",
    "*.arena.dev",
    "localhost",
    "127.0.0.1",
    ...devOrigins,
  ],
};

export default nextConfig;
