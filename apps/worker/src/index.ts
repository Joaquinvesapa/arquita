import {
  browserLaunchOptions,
  createLoginThrottle,
  LOGIN_GAP_MS,
  OPERATION_JOB_QUEUE,
  OPERATION_JOB_QUEUE_OPTIONS,
  operationJobMessageSchema,
} from "@arquita/arca";
import { PgBoss } from "pg-boss";
import { chromium, type Browser } from "playwright";

import { startCleanup } from "./cleanup.ts";
import { loadEnv } from "./env.ts";
import { runJob } from "./run-job.ts";

const env = loadEnv();
const log = (message: string): void => {
  console.log(`${new Date().toISOString()} [worker] ${message}`);
};

if (env.ARCA_WORKER === "off") {
  log(
    "off in this copy: one ARCA session at a time. Jobs wait in the queue. To turn it on: ARCA_WORKER=on in .env, and pnpm dev again.",
  );
  // Not an error: the app and the landing of `pnpm dev` go on.
  process.exit(0);
}

const abort = new AbortController();
const inFlight = new Set<Promise<void>>();
const boss = new PgBoss(env.DATABASE_URL);
boss.on("error", (error) => log(`pg-boss error: ${error.message}`));

await boss.start();
await boss.createQueue(OPERATION_JOB_QUEUE, { ...OPERATION_JOB_QUEUE_OPTIONS });
const launchOptions = browserLaunchOptions({ headless: env.HEADLESS });
let browser = await chromium.launch(launchOptions);
// Shared by every job of this worker: logins start 45-120 s apart.
const loginThrottle = createLoginThrottle({
  minGapMs: LOGIN_GAP_MS.min,
  maxGapMs: LOGIN_GAP_MS.max,
});

/**
 * Relaunches Chromium if it crashed, so one crash does not fail every later
 * job. Concurrent callers share a single relaunch.
 */
let relaunching: Promise<Browser> | undefined;
async function getBrowser(): Promise<Browser> {
  if (browser.isConnected()) return browser;
  relaunching ??= (async () => {
    log("browser disconnected, relaunching");
    browser = await chromium.launch(launchOptions);
    return browser;
  })().finally(() => {
    relaunching = undefined;
  });
  return relaunching;
}

await boss.work(
  OPERATION_JOB_QUEUE,
  { batchSize: 1, localConcurrency: env.WORKER_CONCURRENCY },
  async (jobs) => {
    for (const queued of jobs) {
      const { jobId } = operationJobMessageSchema.parse(queued.data);
      const running = runJob(jobId, {
        getBrowser,
        loginThrottle,
        storageDir: env.STORAGE_DIR,
        signal: abort.signal,
        log,
      });
      inFlight.add(running);
      try {
        await running;
      } finally {
        inFlight.delete(running);
      }
    }
  },
);
await startCleanup(boss, { storageDir: env.STORAGE_DIR, log });
log(`ready: queue=${OPERATION_JOB_QUEUE} concurrency=${env.WORKER_CONCURRENCY}`);

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log(`${signal} received, shutting down`);
  // Let in-flight jobs finish first; only then abort what is still running,
  // which run-job requeues (QUEUED) instead of failing.
  await boss
    .stop({ graceful: true, timeout: 20_000 })
    .catch((e: unknown) => log(`stop: ${String(e)}`));
  abort.abort();
  // Give aborted jobs a moment to persist their QUEUED state before exiting.
  await Promise.race([
    Promise.allSettled(inFlight),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  await browser.close().catch(() => undefined);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
