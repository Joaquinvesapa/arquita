import { setTimeout as sleepFor } from "node:timers/promises";

import type { Frame, Page } from "playwright";
import { z } from "zod";

import { ArcaError } from "../../errors.ts";
import { defineOperation, type OperationContext, type SavedArtifact } from "../../operation.ts";
import { pause, STEP_PAUSE_MS } from "../../pacing.ts";
import { buenosAiresToday } from "../mis-comprobantes/params.ts";
import { digits, enterSistemaRegistral, unexpected } from "../sistema-registral.ts";
import { pdfHoldsCuit } from "./pdf.ts";

export const DATOS_REGISTRALES_OPERATION = "datos-registrales";
export const DATOS_REGISTRALES_PDF_KIND = "datos-registrales-pdf";

export { pdfHoldsCuit } from "./pdf.ts";

export const datosRegistralesParamsSchema = z.object({}).strict();
export type DatosRegistralesParams = z.infer<typeof datosRegistralesParamsSchema>;

export interface DatosRegistralesResult {
  targetCuit: string;
  /** ARCA's `resumen_<CUIT>.pdf`, byte for byte. */
  file: SavedArtifact;
}

export interface DatosRegistralesOptions {
  /** Budget for each navigation and wait. */
  timeoutMs?: number;
  /** Pause between page transitions; defaults to a random 1.5-4 s. */
  pauseBetweenSteps?: (signal: AbortSignal) => Promise<void>;
}

const CONTENT_FRAME = "#iconte";
const CONSULTA_TAB = 'a[href="#2"]';
const INGRESAR = 'a[onclick="DoPost();"]';
const VAADIN_PATH = "/listasabana-web/home";
const EXPORTAR = ".v-button";
const EXPORT_FRAME = '.v-window iframe[src*="resumen_"]';
const NO_REPORT = "ARCA no generó el reporte de datos registrales";

interface FetchedReport {
  status: number;
  contentType: string;
  disposition: string;
  base64: string;
}

/**
 * GETs the report from inside the Vaadin frame: same origin, same session cookies. The page fetch
 * gives up after `timeoutMs`, and a cancelled job stops waiting at once with the same AbortError
 * the pacing pauses raise.
 */
async function fetchReport(
  frame: Frame,
  url: string,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<FetchedReport> {
  signal.throwIfAborted();
  const done = new AbortController();
  const cancelled = sleepFor(2_147_483_647, undefined, {
    signal: AbortSignal.any([signal, done.signal]),
  });
  cancelled.catch(() => undefined);
  const fetched = frame.evaluate(
    async ({ target, limit }) => {
      const response = await fetch(target, {
        credentials: "include",
        signal: AbortSignal.timeout(limit),
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return {
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        disposition: response.headers.get("content-disposition") ?? "",
        base64: btoa(binary),
      };
    },
    { target: url, limit: timeoutMs },
  );
  fetched.catch(() => undefined);
  try {
    return await Promise.race([fetched, cancelled.then(() => fetched)]);
  } catch (error) {
    if (signal.aborted) throw error;
    throw unexpected(NO_REPORT);
  } finally {
    done.abort();
  }
}

/**
 * Downloads ARCA's «Datos registrales» report (Sistema Registral → Consulta → Datos registrales →
 * EXPORTAR) for the job's target person: the PDF ARCA generates, kept exactly as ARCA returns
 * it. Strictly read-only: only the Consulta tab and the EXPORTAR button are used.
 * Screen map: `docs/arca/datos-registrales.md`.
 *
 * Logs never carry CUITs, names, URLs or page text.
 */
export function createDatosRegistrales(options: DatosRegistralesOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseBetweenSteps ??
    ((signal: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal));

  /** Consulta tab → «Datos registrales» INGRESAR; returns the Vaadin frame. */
  async function openDatosRegistrales(popup: Page, signal: AbortSignal): Promise<Frame> {
    const content = popup.frameLocator(CONTENT_FRAME);
    try {
      await content.locator(CONSULTA_TAB).first().click({ timeout: timeoutMs });
      await content.locator(INGRESAR).first().waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected("ARCA no mostró la pestaña Consulta de Sistema Registral");
    }
    await pauseStep(signal);
    try {
      await content.locator(INGRESAR).first().click({ timeout: timeoutMs });
      await content
        .locator(EXPORTAR)
        .filter({ has: content.locator(".v-button-caption", { hasText: /^\s*EXPORTAR\s*$/ }) })
        .first()
        .waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected("ARCA no abrió los datos registrales");
    }
    const frame = popup.frames().find((candidate) => {
      try {
        return new URL(candidate.url()).pathname.startsWith(VAADIN_PATH);
      } catch {
        return false;
      }
    });
    if (!frame) throw unexpected("ARCA no abrió los datos registrales");
    return frame;
  }

  /** Clicks EXPORTAR and reads the window iframe's `src` (its ids change on every load). */
  async function exportSource(frame: Frame): Promise<string> {
    const button = frame
      .locator(EXPORTAR)
      .filter({ has: frame.locator(".v-button-caption", { hasText: /^\s*EXPORTAR\s*$/ }) })
      .first();
    try {
      await button.click({ timeout: timeoutMs });
    } catch {
      throw unexpected("ARCA no mostró el botón Exportar");
    }
    const src = await frame
      .locator(EXPORT_FRAME)
      .first()
      .getAttribute("src", { timeout: timeoutMs })
      .catch(() => null);
    if (!src) throw unexpected(NO_REPORT);
    const url = new URL(src, frame.url());
    if (url.origin !== new URL(frame.url()).origin) throw unexpected(NO_REPORT);
    return url.toString();
  }

  return defineOperation<DatosRegistralesParams, DatosRegistralesResult>({
    id: DATOS_REGISTRALES_OPERATION,
    label: "Datos registrales",
    description: "El reporte de datos registrales que exporta ARCA, en PDF.",
    paramsSchema: datosRegistralesParamsSchema,
    // S4: 183 days from the download, like Mis Comprobantes.
    retention: { [DATOS_REGISTRALES_PDF_KIND]: { from: "created", days: 183 } },
    async run(context: OperationContext) {
      const targetCuit = digits(context.target.cuit);
      const { signal } = context;
      const popup = await enterSistemaRegistral(context, targetCuit, { timeoutMs, pauseStep });
      try {
        await pauseStep(signal);
        const frame = await openDatosRegistrales(popup, signal);
        context.log("datos registrales opened");
        await pauseStep(signal);
        const url = await exportSource(frame);
        const report = await fetchReport(frame, url, timeoutMs, signal);
        const data = new Uint8Array(Buffer.from(report.base64, "base64"));
        const isPdf =
          report.status === 200 &&
          /^application\/pdf\b/i.test(report.contentType) &&
          Buffer.from(data.subarray(0, 5)).toString("latin1") === "%PDF-";
        if (!isPdf) throw unexpected(NO_REPORT);
        if (!pdfHoldsCuit(data, targetCuit, url)) {
          throw new ArcaError(
            "WRONG_PERSON",
            "El reporte de ARCA es de otra persona: no se guardó nada",
          );
        }
        const file = await context.saveArtifact({
          kind: DATOS_REGISTRALES_PDF_KIND,
          fileName: `resumen_${targetCuit}_${buenosAiresToday()}.pdf`,
          mimeType: "application/pdf",
          data,
        });
        context.log("report saved");
        return { targetCuit, file };
      } finally {
        await popup.close().catch(() => undefined);
      }
    },
  });
}

export const datosRegistrales = createDatosRegistrales();
