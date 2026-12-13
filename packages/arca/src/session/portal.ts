import type { Page } from "playwright";

import { ArcaError } from "../errors.ts";
import { pause, STEP_PAUSE_MS } from "../pacing.ts";

const SERVICES_URL = "https://portalcf.cloud.afip.gob.ar/portal/app/mis-servicios";
/** A service card of the rendered list; the static header logo is `a.navbar-brand[title]`. */
const SERVICE_CARD = 'a.panel[role="button"][title]';

export interface OpenPortalServiceOptions {
  /** The card's `title`, e.g. "adminrel" or "mcmp". */
  serviceId: string;
  /** Name for the SERVICE_NOT_ENABLED message, e.g. "Mis Comprobantes". */
  serviceLabel: string;
  /** Budget for each navigation and wait. Defaults to 30 s. */
  timeoutMs?: number;
  /** Pause before the click; defaults to a random 1.5-4 s. */
  pauseStep?: (signal: AbortSignal) => Promise<void>;
  signal: AbortSignal;
}

const unavailable = (diagnostic?: string) =>
  new ArcaError("ARCA_UNAVAILABLE", "ARCA no está respondiendo, se va a reintentar", diagnostic);

/**
 * Opens a service from ARCA's "Mis servicios" and returns its popup. The portal is
 * an SPA that renders the list after load, so this waits for the list itself (never
 * the header logo) before deciding the client lacks the service.
 */
export async function openPortalService(
  page: Page,
  options: OpenPortalServiceOptions,
): Promise<Page> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseStep ?? ((s: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, s));
  try {
    const response = await page.goto(SERVICES_URL, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    if (response && response.status() >= 500) throw unavailable();
  } catch (error) {
    if (error instanceof ArcaError) throw error;
    throw unavailable(error instanceof Error ? error.name : undefined);
  }
  if (new URL(page.url()).hostname === "auth.afip.gob.ar") {
    throw new ArcaError("UNEXPECTED_PAGE", "La sesión de ARCA no está activa");
  }
  try {
    await page.locator(SERVICE_CARD).first().waitFor({ state: "attached", timeout: timeoutMs });
  } catch {
    throw new ArcaError("UNEXPECTED_PAGE", "ARCA no mostró la lista de servicios");
  }
  const card = page.locator(`a.panel[role="button"][title="${options.serviceId}"]`).first();
  if ((await card.count()) === 0) {
    throw new ArcaError(
      "SERVICE_NOT_ENABLED",
      `El cliente no tiene habilitado el servicio ${options.serviceLabel} en ARCA`,
    );
  }
  options.signal.throwIfAborted();
  await pauseStep(options.signal);
  const opened = page.context().waitForEvent("page", { timeout: timeoutMs });
  opened.catch(() => undefined);
  await card.click({ timeout: timeoutMs });
  let popup: Page;
  try {
    popup = await opened;
  } catch {
    throw new ArcaError("UNEXPECTED_PAGE", `ARCA no abrió ${options.serviceLabel}`);
  }
  try {
    await popup.waitForLoadState("domcontentloaded", { timeout: timeoutMs });
  } catch {
    await popup.close().catch(() => undefined);
    throw new ArcaError("UNEXPECTED_PAGE", `${options.serviceLabel} no cargó`);
  }
  return popup;
}
