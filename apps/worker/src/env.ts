import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { parseKey } from "@arquita/crypto";
import { z } from "zod";

const ROOT_ENV = resolve(import.meta.dirname, "../../../.env");
if (existsSync(ROOT_ENV)) process.loadEnvFile(ROOT_ENV);

const booleanString = z
  .enum(["true", "false", "1", "0"])
  .transform((value) => value === "true" || value === "1");

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  CREDENTIALS_ENCRYPTION_KEY: z.string().refine(
    (value) => {
      try {
        parseKey(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: "must be 32 random bytes encoded as base64 (openssl rand -base64 32)" },
  ),
  STORAGE_DIR: z.string().min(1).default("./storage"),
  // One ARCA session at a time by default (behavior profile, docs/arca-automation-research.md).
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(1),
  HEADLESS: booleanString.default(true),
  // Only `pnpm copy:up` writes "off", in the .env of a worktree: the worker of a copy could open
  // a second ARCA session. Missing (main checkout, production) means that the worker runs.
  ARCA_WORKER: z.enum(["on", "off"]).default("on"),
});

export type WorkerEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    // Only variable names and messages: never echo values.
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid worker environment: ${problems.join("; ")}`);
  }
  return parsed.data;
}
