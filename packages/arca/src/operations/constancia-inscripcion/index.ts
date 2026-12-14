import type { Page } from "playwright";
import { z } from "zod";

import { ArcaError } from "../../errors.ts";
import { defineOperation, type OperationContext, type SavedArtifact } from "../../operation.ts";
import { pause, STEP_PAUSE_MS } from "../../pacing.ts";
import { buenosAiresToday } from "../mis-comprobantes/params.ts";
import {
  bodyText as readBody,
  digits,
  enterSistemaRegistral,
  SISTEMA_REGISTRAL_PATH as SERVICE_PATH,
  unexpected,
} from "../sistema-registral.ts";
import { parseConstanciaText } from "./parse.ts";

export const CONSTANCIA_INSCRIPCION_OPERATION = "constancia-inscripcion";

export { parseConstanciaText, type ParsedConstancia } from "./parse.ts";

export type ConstanciaTipo = "inscripcion" | "opcion-monotributo";

export interface ConstanciaDocument {
  tipo: ConstanciaTipo;
  /** ISO dates (YYYY-MM-DD); null when the page did not show them (see `warnings`). */
  validFrom: string | null;
  validUntil: string | null;
  verifier: string | null;
  /** HH:MM:SS. */
  issuedAt: string | null;
  file: SavedArtifact;
}

export interface ConstanciaInscripcionResult {
  targetCuit: string;
  /** ARCA's word: it shows the tipo selector or the Opción constancia only to monotributistas. */
  monotributista: boolean;
  /**
   * Inscripción first, then Opción - Monotributo when ARCA offers it. Some monotributistas only
   * get the Opción one: ARCA shows it directly, without the selector.
   */
  documents: ConstanciaDocument[];
  warnings?: string[];
}

export const constanciaInscripcionParamsSchema = z.object({}).strict();
export type ConstanciaInscripcionParams = z.infer<typeof constanciaInscripcionParamsSchema>;

export interface ConstanciaInscripcionOptions {
  /** Budget for each navigation and wait. */
  timeoutMs?: number;
  /** Pause between page transitions; defaults to a random 1.5-4 s. */
  pauseBetweenSteps?: (signal: AbortSignal) => Promise<void>;
}

const CONSTANCIA_TEXT = "CONSTANCIA DE INSCRIPCION";
/** Title of the Opción - Monotributo constancia, which some monotributistas get directly. */
const OPCION_TEXT = /CONSTANCIA DE OPCI[OÓ]N/i;
const SELECTOR = "select[name=tipoCertificado]";
const SUBMIT = "input[type=submit][value=Consultar]";
/** ARCA's IMPRIMIR PANTALLA: `<a href="javascript:self.print()">`. */
const PRINT_BUTTON = 'a[href*="print()"]';
const PRINT_FLAG = "__gestionArcaPrintRequested";

/*
 * Chrome's print dialog defaults, measured on PDFs the accountant saved with IMPRIMIR PANTALLA
 * (Chrome 157, 2026-12-04): Letter, header and footer at 24pt from the side edges in 8pt
 * LiberationSans, header "12/4/26, 10:13 AM" + document title, footer page URL + "1/1".
 */
const PRINT_MARGIN = { top: "0.4in", bottom: "0.4in", left: "0", right: "0" };
const PRINT_TEXT_STYLE =
  "font-family: 'Liberation Sans', Arial, sans-serif; font-size: 8pt; width: 100%; display: flex; padding: 0 24pt; box-sizing: border-box; white-space: nowrap;";
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Chrome's header: short date and time in Buenos Aires, then the page title, centered. */
export function printHeader(now: Date): string {
  const stamp = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "short",
  }).format(now);
  // Chrome centers the title in the space left after the date (measured: 30pt gap).
  return `<div style="${PRINT_TEXT_STYLE}"><span style="flex: none; padding-right: 30.3pt">${escapeHtml(stamp)}</span><span class="title" style="flex: 1; text-align: center"></span></div>`;
}

/** Chrome's footer: the Sistema Registral page URL the accountant prints from, and the page count. */
export function printFooter(targetCuit: string): string {
  const url = `https://seti.afip.gob.ar/padron-puc-consulta-internet/ResponsiveIndexInternetAction.do?idPersona=${targetCuit}`;
  return `<div style="${PRINT_TEXT_STYLE}"><span style="flex: 1">${escapeHtml(url)}</span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`;
}

const TIPOS: Record<
  ConstanciaTipo,
  { option: string; kind: string; filePrefix: string; label: string }
> = {
  inscripcion: {
    option: "1",
    kind: "constancia-inscripcion-pdf",
    filePrefix: "constancia-inscripcion",
    label: "Inscripción",
  },
  "opcion-monotributo": {
    option: "2",
    kind: "constancia-opcion-monotributo-pdf",
    filePrefix: "constancia-opcion-monotributo",
    label: "Opción - Monotributo",
  },
};

const CUIT_PATTERN = /\d{2}-\d{8}-\d/g;

/**
 * Downloads ARCA's "Constancia de inscripción" (and, for monotributistas, the
 * "Opción - Monotributo" one) for the job's target person by printing the
 * Sistema Registral page to PDF, and reads vigencia and verificador from it.
 * Strictly read-only: it only visits the person index and the constancia pages.
 *
 * Logs never carry CUITs, names or page text.
 */
export function createConstanciaInscripcion(options: ConstanciaInscripcionOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseBetweenSteps ??
    ((signal: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal));

  const bodyText = (page: Page) => readBody(page, timeoutMs);

  /**
   * GET ConstanciaForwardAction.do and wait for what ARCA shows: the Inscripción constancia
   * (not a monotributista), the tipo selector, or the Opción constancia (monotributistas).
   */
  async function openConstancia(popup: Page): Promise<"inscripcion" | "selector" | "opcion"> {
    try {
      await popup.goto(
        new URL(`${SERVICE_PATH}ConstanciaForwardAction.do`, popup.url()).toString(),
        {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        },
      );
      await popup
        .locator(SELECTOR)
        .or(popup.getByText(CONSTANCIA_TEXT))
        .or(popup.getByText(OPCION_TEXT))
        .first()
        .waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected("ARCA no mostró la constancia de inscripción");
    }
    if ((await popup.locator(SELECTOR).count()) > 0) return "selector";
    // The Inscripción title decides first, as before the Opción page was known.
    if ((await popup.getByText(CONSTANCIA_TEXT).count()) > 0) return "inscripcion";
    return "opcion";
  }

  async function submitType(popup: Page, tipo: ConstanciaTipo): Promise<void> {
    try {
      await popup.locator(SELECTOR).selectOption(TIPOS[tipo].option, { timeout: timeoutMs });
      await popup.locator(SUBMIT).first().click({ timeout: timeoutMs });
      // The old form is gone once the constancia page replaces it.
      await popup.locator(SELECTOR).waitFor({ state: "detached", timeout: timeoutMs });
      await popup.waitForLoadState("domcontentloaded", { timeout: timeoutMs });
    } catch {
      throw unexpected(`ARCA no mostró la constancia de ${TIPOS[tipo].label}`);
    }
  }

  /** The constancia on screen must be the target's before it is printed. */
  async function readConstancia(popup: Page, targetCuit: string): Promise<string> {
    const text = await bodyText(popup).catch(() => {
      throw unexpected("ARCA no mostró la constancia");
    });
    const labeled = /CUIT:\s*(\d{2}-\d{8}-\d)/i.exec(text);
    const found = labeled ? [labeled[1]!] : (text.match(CUIT_PATTERN) ?? []);
    if (found.length === 0 || found.some((cuit) => digits(cuit) !== targetCuit)) {
      throw new ArcaError(
        "WRONG_PERSON",
        "La constancia de ARCA es de otra persona: no se descargó nada",
      );
    }
    return text;
  }

  /**
   * Prints the constancia the way the accountant does (L15): clicks ARCA's IMPRIMIR PANTALLA,
   * which only calls `self.print()`. Headless Chromium has no print dialog, so the call is
   * captured and the page is printed with the same engine and the dialog's defaults: Letter,
   * no background graphics, and Chrome's header (date, title) and footer (URL, page count).
   */
  async function printPdf(popup: Page, targetCuit: string): Promise<Uint8Array> {
    const button = popup.locator(PRINT_BUTTON).first();
    if ((await button.count()) === 0) {
      throw unexpected("ARCA no mostró el botón Imprimir pantalla de la constancia");
    }
    let requested = false;
    try {
      await popup.evaluate((flag) => {
        Reflect.set(globalThis, flag, false);
        Reflect.set(globalThis, "print", () => Reflect.set(globalThis, flag, true));
      }, PRINT_FLAG);
      await button.click({ timeout: timeoutMs });
      // A javascript: link runs after the click resolves.
      requested = await popup
        .waitForFunction((flag) => Reflect.get(globalThis, flag) === true, PRINT_FLAG, {
          timeout: timeoutMs,
        })
        .then(
          () => true,
          () => false,
        );
    } catch {
      throw unexpected("No se pudo imprimir la constancia");
    }
    if (!requested) throw unexpected("ARCA no imprimió la constancia");
    try {
      return await popup.pdf({
        format: "Letter",
        printBackground: false,
        displayHeaderFooter: true,
        headerTemplate: printHeader(new Date()),
        footerTemplate: printFooter(targetCuit),
        margin: PRINT_MARGIN,
      });
    } catch {
      throw unexpected("No se pudo imprimir la constancia");
    }
  }

  return defineOperation<ConstanciaInscripcionParams, ConstanciaInscripcionResult>({
    id: CONSTANCIA_INSCRIPCION_OPERATION,
    label: "Descargar constancia de inscripción",
    description:
      "Descarga la constancia de inscripción de ARCA en PDF, con su vigencia y verificador; a los monotributistas, la constancia de opción (y la de inscripción si ARCA la ofrece).",
    paramsSchema: constanciaInscripcionParamsSchema,
    // 90 days after the vigencia ends (S8); with no vigencia read, 120 days after printing.
    retention: {
      [TIPOS.inscripcion.kind]: { from: "expiry", days: 90 },
      [TIPOS["opcion-monotributo"].kind]: { from: "expiry", days: 90 },
    },
    async run(context: OperationContext) {
      const targetCuit = digits(context.target.cuit);
      const { signal } = context;
      const popup = await enterSistemaRegistral(context, targetCuit, { timeoutMs, pauseStep });
      try {
        const documents: ConstanciaDocument[] = [];
        const warnings: string[] = [];
        const date = buenosAiresToday();

        async function printDocument(tipo: ConstanciaTipo): Promise<void> {
          const text = await readConstancia(popup, targetCuit);
          const parsed = parseConstanciaText(text);
          const complete =
            parsed.validFrom !== null && parsed.validUntil !== null && parsed.verifier !== null;
          if (!complete && tipo === "inscripcion") {
            throw new ArcaError(
              "EXPORT_FORMAT_CHANGED",
              "ARCA cambió el formato de la constancia: no se encontró la vigencia o el verificador",
            );
          }
          const data = await printPdf(popup, targetCuit);
          const spec = TIPOS[tipo];
          const file = await context.saveArtifact({
            kind: spec.kind,
            fileName: `${spec.filePrefix}_${targetCuit}_${date}.pdf`,
            mimeType: "application/pdf",
            data,
            expiresOn: complete ? parsed.validUntil : null,
          });
          if (complete) {
            context.log(`printed: ${tipo}`);
            documents.push({ tipo, ...parsed, file });
          } else {
            context.log(`printed: ${tipo}, vigencia or verificador not found`);
            warnings.push(
              `No se pudo leer la vigencia o el verificador de la constancia de ${spec.label}: se guardó el PDF sin esos datos`,
            );
            documents.push({
              tipo,
              validFrom: null,
              validUntil: null,
              verifier: null,
              issuedAt: null,
              file,
            });
          }
        }

        await pauseStep(signal);
        const shape = await openConstancia(popup);
        if (shape === "inscripcion") {
          await printDocument("inscripcion");
        } else if (shape === "opcion") {
          // ARCA offers this person no Inscripción: the Opción is the only constancia to print.
          await printDocument("opcion-monotributo");
        } else {
          await submitType(popup, "inscripcion");
          await printDocument("inscripcion");
          await pauseStep(signal);
          if ((await openConstancia(popup)) !== "selector") {
            throw unexpected("ARCA no volvió a mostrar el selector de constancias");
          }
          await submitType(popup, "opcion-monotributo");
          await printDocument("opcion-monotributo");
        }
        return {
          targetCuit,
          monotributista: shape !== "inscripcion",
          documents,
          ...(warnings.length > 0 ? { warnings } : {}),
        };
      } finally {
        await popup.close().catch(() => undefined);
      }
    },
  });
}

export const constanciaInscripcion = createConstanciaInscripcion();
