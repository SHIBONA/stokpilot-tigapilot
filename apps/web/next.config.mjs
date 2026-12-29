import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // NEXT_DIST_DIR opsional: pakai folder build terpisah saat verifikasi agar tidak bentrok dengan `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  experimental: {
    cpus: 2,
  },
  outputFileTracingRoot: __dirname,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingIncludes: {
    "/api/**/*": [
      "./lib/sql/*.sql",
      "../../supabase/migrations/*.sql",
      "../../services/supplier-hub/catalog.json",
    ],
  },
};

export default nextConfig;
