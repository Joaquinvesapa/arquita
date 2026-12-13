import type { Page } from "playwright";

import { ArcaError } from "../errors.ts";

export const ARCA_PORTAL_URL = "https://portalcf.cloud.afip.gob.ar/portal/app/";
const AUTH_HOST = "auth.afip.gob.ar";
const EXPIRED_PATH = "expiredSession";
/** The portal header shows the user's name and CUIT, e.g. `NOMBRE [20-12345678-9]`. */
const LOGGED_IN_HEADER = /\[\d{2}-\d{8}-\d\]/;

export interface ArcaProbeOptions {
  portalUrl?: string;
  timeoutMs?: number;
}

/**
 * Checks whether the context's cookies still hold a live ARCA session by
 * opening the portal: ARCA sends expired sessions to /expiredSession and then to
 * the login page. True only with a visible logged-in header; leaves `page` on
 * the portal when it returns true. Sends no credentials.
 */
export async function isArcaSessionAlive(
  page: Page,
  signal: AbortSignal,
  options: ArcaProbeOptions = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const portalUrl = new URL(options.portalUrl ?? ARCA_PORTAL_URL);
  signal.throwIfAborted();
  try {
    const response = await page.goto(portalUrl.href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    if (response && response.status() >= 500) {
      throw new ArcaError("ARCA_UNAVAILABLE", "ARCA no está respondiendo, se va a reintentar");
    }
  } catch (error) {
    if (error instanceof ArcaError) throw error;
    throw new ArcaError(
      "ARCA_UNAVAILABLE",
      "ARCA no está respondiendo, se va a reintentar",
      error instanceof Error ? error.name : undefined,
    );
  }
  // A dead session first lands on the portal's own /expiredSession page and
  // only later redirects to the login, so the host alone proves nothing. Wait
  // for a positive signal (the logged-in header) or a dead one; neither within
  // the timeout means log in again.
  const isDead = (url: URL) => url.hostname === AUTH_HOST || url.pathname.includes(EXPIRED_PATH);
  const dead = page.waitForURL(isDead, { timeout: timeoutMs }).then(() => false);
  const alive = page
    .getByText(LOGGED_IN_HEADER)
    .first()
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(() => true);
  const live = await Promise.any([dead, alive]).catch(() => false);
  if (!live) return false;
  const url = new URL(page.url());
  return url.hostname === portalUrl.hostname && !isDead(url);
}
