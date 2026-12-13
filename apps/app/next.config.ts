import { existsSync } from "node:fs";
import { resolve } from "node:path";

import type { NextConfig } from "next";

const monorepoRoot = resolve(import.meta.dirname, "../..");

// Local dev reads the repo-root .env; production injects real env vars.
const rootEnv = resolve(monorepoRoot, ".env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: monorepoRoot,
  turbopack: { root: monorepoRoot },
  transpilePackages: [
    "@gestion-arca/ui",
    "@gestion-arca/db",
    "@gestion-arca/crypto",
    "@gestion-arca/arca",
  ],
  poweredByHeader: false,
};

export default nextConfig;
