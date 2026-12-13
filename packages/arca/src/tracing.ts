import type { BrowserContext } from "playwright";

/**
 * Job tracing. Playwright traces record every typed value and cannot mask
 * secrets, so tracing starts only after the login (see session/login.ts) and
 * is kept only when the job fails. Snapshots stay off: they bring the network
 * log, whose request headers carry the live ARCA session cookies.
 */
export async function startJobTracing(context: BrowserContext): Promise<void> {
  await context.tracing.start({ screenshots: true, snapshots: false, sources: false });
}

/** Saves the trace to `path` when given; otherwise discards it. */
export async function stopJobTracing(context: BrowserContext, path?: string): Promise<void> {
  await context.tracing.stop(path === undefined ? undefined : { path });
}
