import type { Page } from "playwright";

import { ArcaError } from "../errors.ts";
import type { OperationContext } from "../operation.ts";
import { openPortalService } from "../session/portal.ts";

/**
 * Shared steps of ARCA's Sistema Registral (padron-puc-consulta-internet): open the portal card,
 * choose the target person by CUIT and check the «Representando a» header names it. Used by
 * every operation that starts in Sistema Registral (constancia-inscripcion, datos-registrales).
 * Screen map: `docs/arca/constancia-inscripcion.md`.
 */
export const SISTEMA_REGISTRAL_SERVICE_ID = "padron-puc-consulta-internet";
export const SISTEMA_REGISTRAL_LABEL = "Sistema Registral";
export const SISTEMA_REGISTRAL_PATH = "/padron-puc-consulta-internet/";
export const SISTEMA_REGISTRAL_CHOOSER_TEXT = "Elegí una persona para ingresar";

export const unexpected = (message: string) => new ArcaError("UNEXPECTED_PAGE", message);
export const digits = (value: string): string => value.replace(/\D/g, "");

export const bodyText = (page: Page, timeoutMs: number) =>
  page.locator("body").innerText({ timeout: timeoutMs });

/** Picks the target in the chooser by CUIT, navigating to its link; never by position. */
export async function pickPerson(
  popup: Page,
  targetCuit: string,
  timeoutMs: number,
): Promise<void> {
  const links = popup.locator('a[href*="ResponsiveIndexInternetAction.do?idPersona="]');
  const hrefs = await links.evaluateAll((anchors) =>
    anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
  );
  const href = hrefs.find((candidate) => {
    const id = /idPersona=(\d+)/.exec(candidate);
    return id !== null && id[1] === targetCuit;
  });
  if (href === undefined) {
    throw new ArcaError(
      "SERVICE_NOT_ENABLED",
      "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
    );
  }
  try {
    await popup.goto(new URL(href, popup.url()).toString(), {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
  } catch {
    throw unexpected("ARCA no abrió la persona elegida en Sistema Registral");
  }
}

/** Safety check: the "Representando a" header must name the target before anything is read. */
export async function assertRepresenting(
  popup: Page,
  targetCuit: string,
  timeoutMs: number,
): Promise<void> {
  let text: string;
  try {
    text = await bodyText(popup, timeoutMs);
  } catch {
    throw unexpected("ARCA no mostró a quién representa el ingreso");
  }
  // Live header: "Representando a <name> CUIT <logged-in user> CUIT <represented>
  // Salir". The represented CUIT is the last one before "Salir" (both are equal
  // when the user represents themselves).
  const block = /Representando\s+a([\s\S]{0,300}?)(?:Salir|$)/i.exec(text);
  const cuits = block ? (block[1] ?? "").match(/\d{2}-\d{8}-\d/g) : null;
  const represented = cuits?.at(-1);
  if (!represented) throw unexpected("ARCA no mostró a quién representa el ingreso");
  if (digits(represented) !== targetCuit) {
    throw new ArcaError(
      "WRONG_PERSON",
      "ARCA está operando sobre otra persona: no se descargó nada",
    );
  }
}

export interface EnterSistemaRegistralOptions {
  timeoutMs: number;
  pauseStep: (signal: AbortSignal) => Promise<void>;
}

/**
 * Opens Sistema Registral, chooses the target person when ARCA shows the chooser and checks the
 * header names it. Returns the popup on the person's index; the caller closes it. On failure the
 * popup is closed here.
 */
export async function enterSistemaRegistral(
  context: OperationContext,
  targetCuit: string,
  { timeoutMs, pauseStep }: EnterSistemaRegistralOptions,
): Promise<Page> {
  const { signal } = context;
  const popup = await openPortalService(context.page, {
    serviceId: SISTEMA_REGISTRAL_SERVICE_ID,
    serviceLabel: SISTEMA_REGISTRAL_LABEL,
    timeoutMs,
    pauseStep,
    signal,
  });
  try {
    context.log("service opened");
    const chooser = popup.getByText(SISTEMA_REGISTRAL_CHOOSER_TEXT);
    const header = popup.getByText(/Representando\s+a/i);
    try {
      await chooser.or(header).first().waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected("Sistema Registral mostró una pantalla desconocida");
    }
    if ((await chooser.count()) > 0) {
      await pauseStep(signal);
      await pickPerson(popup, targetCuit, timeoutMs);
      context.log("person selected");
    }
    await assertRepresenting(popup, targetCuit, timeoutMs);
    return popup;
  } catch (error) {
    await popup.close().catch(() => undefined);
    throw error;
  }
}
