import type { Dialog, Page } from "playwright";

import { ArcaError } from "../../errors.ts";
import { defineOperation, type OperationContext, type SavedArtifact } from "../../operation.ts";
import { pause, STEP_PAUSE_MS } from "../../pacing.ts";
import { openPortalService } from "../../session/portal.ts";
import { printHeader } from "../constancia-inscripcion/index.ts";
import { buenosAiresToday } from "../mis-comprobantes/params.ts";
import { digits, unexpected } from "../sistema-registral.ts";
import { ccmaParamsSchema, ccmaPeriodLabel, type CcmaParams } from "./params.ts";
import { parseCcmaRows, parseCcmaSummary } from "./parse.ts";
import { buildCcmaXlsx, CCMA_XLSX_MIME_TYPE } from "./xlsx.ts";

export const CCMA_OPERATION = "ccma";

/** The portal card's `title` (confirmed in the live run: the service's path on servicios2). */
export const CCMA_SERVICE_ID = "ccam";
export const CCMA_KINDS = { xlsx: "ccma-xlsx", pdf: "ccma-pdf" } as const;
/** Shown by the app as «Sin CCMA» (design/ccma/04-gestion-ccma.html). */
export const NO_CCMA_MESSAGE =
  "ARCA no le muestra cuenta corriente: no es monotributista ni autónomo.";

export {
  CCMA_MAX_MONTHS,
  CCMA_MESSAGES,
  CCMA_MIN_PERIOD,
  CCMA_OUTPUTS,
  ccmaMonthCount,
  ccmaParamsSchema,
  ccmaPeriodLabel,
  ccmaPeriodPresets,
  validateCcmaPeriod,
  type CcmaOutput,
  type CcmaParams,
  type CcmaPeriodIssue,
  type CcmaPeriodPreset,
} from "./params.ts";
export { parseCcmaAmount, parseCcmaRows, parseCcmaSummary, type CcmaGroup } from "./parse.ts";
export { buildCcmaXlsx, CCMA_SHEET_NAME, CCMA_XLSX_MIME_TYPE } from "./xlsx.ts";

export interface CcmaResult {
  targetCuit: string;
  periodFrom: string;
  periodTo: string;
  /** «FECHA DE CÁLCULO» of P04 (YYYY-MM-DD). */
  calculationDate: string;
  /** (período, impuesto) groups read. */
  rows: number;
  files: { xlsx?: SavedArtifact; pdf?: SavedArtifact };
}

export interface CcmaOptions {
  /** Budget for each navigation and wait. */
  timeoutMs?: number;
  /** Pause between page transitions; defaults to a random 1.5-4 s. */
  pauseBetweenSteps?: (signal: AbortSignal) => Promise<void>;
}

const PICKER = "select[name=selectCuit]";
const PICK_BUTTON = "input[name=btnEnvia]";
const P02_FORM = "form[name=frm] input[name=perdesde2]";
const CALCULATE = "input[name=CalDeud]";
/** «Mostrar N períodos»: ARCA renders it only when the range has more than 12 períodos. */
const RANGE = "select#rango";
const TABLE = "div#contenedor";
const P02_URL = /P02_ctacte\.asp/i;
const P04_URL = /P04_ctacte\.asp/i;
const OLDER = "#mas0";
const STALE_MARK = "data-gestion-arca-stale";
const HEADER_CUIT = /CUIT:\s*(\d{2}-?\d{8}-?\d)/i;
/** Safety cap on table pages: a ≤ 48-month period fits in one page with rango 48. */
const MAX_PAGES = 10;

// Chrome's print dialog defaults, as in constancia-inscripcion (Letter, 0.4in, 8pt header/footer).
const PRINT_MARGIN = { top: "0.4in", bottom: "0.4in", left: "0", right: "0" };
const PRINT_TEXT_STYLE =
  "font-family: 'Liberation Sans', Arial, sans-serif; font-size: 8pt; width: 100%; display: flex; padding: 0 24pt; box-sizing: border-box; white-space: nowrap;";
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Chrome's footer: the CCMA page URL (no query string) and the page count. */
function printFooter(pageUrl: string): string {
  const url = new URL(pageUrl);
  return `<div style="${PRINT_TEXT_STYLE}"><span style="flex: 1">${escapeHtml(url.origin + url.pathname)}</span><span><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`;
}

/**
 * Reads ARCA's CCMA «ÚLTIMA DEUDA CALCULADA» for the job's target person and period and saves the
 * Excel (S4-S5) and/or ARCA's page printed as PDF (S3). Read-only: it never touches «VOLANTE DE
 * PAGO» nor any other write-like control. Screen map: docs/arca/ccma.md.
 *
 * Logs never carry CUITs, names or amounts.
 */
export function createCcma(options: CcmaOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseBetweenSteps ??
    ((signal: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal));

  async function waitVisible(page: Page, selector: string, what: string): Promise<void> {
    try {
      await page.locator(selector).first().waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected(`ARCA no mostró ${what}`);
    }
  }

  /** Picks the target in «Selecciona la CUIT a representar» by its CUIT, never by position. */
  async function choosePerson(popup: Page, targetCuit: string): Promise<void> {
    const header = popup.getByText(HEADER_CUIT);
    try {
      await popup
        .locator(PICKER)
        .or(header)
        .first()
        .waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected("CCMA mostró una pantalla desconocida");
    }
    if ((await popup.locator(PICKER).count()) === 0) return;
    const values = await popup
      .locator(`${PICKER} option`)
      .evaluateAll((choices) => choices.map((choice) => choice.getAttribute("value") ?? ""));
    const value = values.find((candidate) => digits(candidate) === targetCuit);
    if (value === undefined) throw new ArcaError("NO_CCMA", NO_CCMA_MESSAGE);
    try {
      await popup.locator(PICKER).selectOption(value, { timeout: timeoutMs });
      await popup.locator(PICK_BUTTON).click({ timeout: timeoutMs });
      await popup.locator(PICKER).waitFor({ state: "detached", timeout: timeoutMs });
    } catch {
      throw unexpected("CCMA no abrió la CUIT elegida");
    }
  }

  /** Safety check: the header CUIT must be the target's before anything is calculated or read. */
  async function assertHeader(popup: Page, targetCuit: string): Promise<void> {
    let text: string;
    try {
      await popup.getByText(HEADER_CUIT).first().waitFor({ state: "visible", timeout: timeoutMs });
      text = await popup.locator("body").innerText({ timeout: timeoutMs });
    } catch {
      throw unexpected("CCMA no mostró la CUIT elegida en el encabezado");
    }
    const found = HEADER_CUIT.exec(text)?.[1];
    if (found === undefined || digits(found) !== targetCuit) {
      throw new ArcaError(
        "WRONG_PERSON",
        "El CCMA de ARCA es de otra persona: no se calculó ni descargó nada",
      );
    }
  }

  /** «CUENTA CORRIENTE» → «Recálculo de Deuda a Fecha» through ARCA's own menu helper. */
  async function openRecalculation(popup: Page): Promise<void> {
    // «Elegir CUIT» may land directly on P02: navigating again would re-submit the form.
    if (P02_URL.test(popup.url()) && (await popup.locator(P02_FORM).isVisible())) return;
    try {
      const hasHelper = await popup.evaluate(
        () => typeof Reflect.get(globalThis, "envia") === "function",
      );
      if (hasHelper) {
        const navigated = popup.waitForURL(P02_URL, { timeout: timeoutMs });
        await popup.evaluate(() => {
          (Reflect.get(globalThis, "envia") as (page: string) => void)("P02_ctacte.asp");
        });
        await navigated;
      } else {
        await popup.goto(new URL("P02_ctacte.asp", popup.url()).toString(), {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        });
      }
    } catch {
      throw unexpected("CCMA no abrió el recálculo de deuda");
    }
    await waitVisible(popup, P02_FORM, "el formulario de recálculo de deuda");
  }

  /**
   * Fills the period (MM/AAAA), keeps ARCA's fecha de cálculo (today) and clicks «CALCULO DE
   * DEUDA» once. An alert means ARCA rejected the params: the job fails, it is never retried.
   */
  async function calculate(popup: Page, params: CcmaParams): Promise<void> {
    let alertText: string | undefined;
    let onAlert: (() => void) | undefined;
    const alerted = new Promise<void>((resolve) => {
      onAlert = resolve;
    });
    const handler = (dialog: Dialog) => {
      alertText ??= dialog.message();
      dialog.dismiss().catch(() => undefined);
      onAlert?.();
    };
    popup.on("dialog", handler);
    try {
      try {
        await popup.locator("input[name=perdesde2]").fill(ccmaPeriodLabel(params.periodFrom));
        await popup.locator("input[name=perhasta2]").fill(ccmaPeriodLabel(params.periodTo));
        await popup.locator(CALCULATE).click({ timeout: timeoutMs });
      } catch {
        throw unexpected("CCMA no aceptó el período");
      }
      // P04 by its own markers: «Mostrar N períodos» is missing for ranges of up to 12 períodos.
      const p04 = popup
        .waitForURL(P04_URL, { timeout: timeoutMs })
        .then(() => popup.locator(TABLE).waitFor({ state: "attached", timeout: timeoutMs }))
        .then(() => "p04" as const);
      p04.catch(() => undefined);
      const outcome = await Promise.race([p04, alerted.then(() => "alert" as const)]).catch(
        () => "timeout" as const,
      );
      if (outcome === "alert" || alertText !== undefined) {
        throw new ArcaError(
          "INVALID_PARAMS",
          `ARCA rechazó el cálculo de deuda: ${alertText ?? ""}`.trim(),
        );
      }
      if (outcome !== "p04") {
        throw unexpected("CCMA no mostró la última deuda calculada después del cálculo");
      }
    } finally {
      popup.off("dialog", handler);
    }
  }

  /** Runs `action` (which reloads `div#contenedor`) and waits for the new table. */
  async function reloadTable(popup: Page, action: () => Promise<void>, what: string) {
    try {
      await popup.locator(TABLE).evaluate((element, mark) => {
        const marker = element.ownerDocument.createElement("i");
        marker.setAttribute(mark, "1");
        element.appendChild(marker);
      }, STALE_MARK);
      await action();
      await popup
        .locator(`${TABLE} [${STALE_MARK}]`)
        .waitFor({ state: "detached", timeout: timeoutMs });
    } catch {
      throw unexpected(`CCMA no actualizó la tabla ${what}`);
    }
  }

  const hidden = async (popup: Page, name: string): Promise<string | undefined> => {
    const input = popup.locator(`input[name=${name}], input#${name}`).first();
    return (await input.count()) > 0 ? (await input.inputValue()).trim().toUpperCase() : undefined;
  };

  const tableHtml = async (popup: Page): Promise<string> => {
    try {
      return await popup.locator(TABLE).innerHTML({ timeout: timeoutMs });
    } catch {
      throw unexpected("CCMA no mostró la tabla de deuda");
    }
  };

  async function printPdf(popup: Page): Promise<Uint8Array> {
    try {
      return await popup.pdf({
        format: "Letter",
        printBackground: false,
        displayHeaderFooter: true,
        headerTemplate: printHeader(new Date()),
        footerTemplate: printFooter(popup.url()),
        margin: PRINT_MARGIN,
      });
    } catch {
      throw unexpected("No se pudo imprimir la última deuda calculada");
    }
  }

  return defineOperation<CcmaParams, CcmaResult>({
    id: CCMA_OPERATION,
    label: "CCMA: cuenta corriente de monotributistas y autónomos",
    description:
      "Bajá la deuda de ARCA de un período, en Excel, en el PDF de ARCA o en los dos, para cada cliente y las personas que representa.",
    paramsSchema: ccmaParamsSchema,
    // 183 days after the download (design/ccma/01-configuracion-arriba.html).
    retention: {
      [CCMA_KINDS.xlsx]: { from: "created", days: 183 },
      [CCMA_KINDS.pdf]: { from: "created", days: 183 },
    },
    async run(context: OperationContext, params: CcmaParams) {
      const targetCuit = digits(context.target.cuit);
      const { signal } = context;
      const popup = await openPortalService(context.page, {
        serviceId: CCMA_SERVICE_ID,
        serviceLabel: "CCMA",
        timeoutMs,
        pauseStep,
        signal,
      });
      try {
        context.log("service opened");
        await choosePerson(popup, targetCuit);
        await assertHeader(popup, targetCuit);
        context.log("person selected");

        await pauseStep(signal);
        await openRecalculation(popup);
        await pauseStep(signal);
        await calculate(popup, params);
        context.log("debt calculated");
        await assertHeader(popup, targetCuit);

        if ((await popup.locator(RANGE).count()) > 0) {
          await pauseStep(signal);
          await reloadTable(
            popup,
            async () => {
              await popup.locator(RANGE).selectOption("48", { timeout: timeoutMs });
            },
            "con 48 períodos",
          );
        }
        const summary = parseCcmaSummary(
          await popup.locator("body").innerText({ timeout: timeoutMs }),
        );
        const pages = [await tableHtml(popup)];

        // ARCA's page with every período of the period, printed before paging the table.
        const pdf = params.outputs.includes("pdf") ? await printPdf(popup) : undefined;

        while ((await hidden(popup, "existePeriodoMinimo")) === "N") {
          if (pages.length >= MAX_PAGES) throw unexpected("CCMA mostró demasiadas páginas");
          if ((await popup.locator(OLDER).count()) === 0) {
            throw unexpected("CCMA no mostró la flecha de períodos anteriores");
          }
          await pauseStep(signal);
          await reloadTable(
            popup,
            () => popup.locator(OLDER).first().click({ timeout: timeoutMs }),
            "con los períodos anteriores",
          );
          pages.push(await tableHtml(popup));
        }
        const rows = pages.flatMap((page) => parseCcmaRows(page));
        context.log(`table read: ${rows.length} rows in ${pages.length} pages`);

        const calculationDate = summary.calculationDate ?? buenosAiresToday();
        const baseName = `CCMA_${targetCuit}_${params.periodFrom}_${params.periodTo}`;
        const files: CcmaResult["files"] = {};
        if (params.outputs.includes("xlsx")) {
          files.xlsx = await context.saveArtifact({
            kind: CCMA_KINDS.xlsx,
            fileName: `${baseName}.xlsx`,
            mimeType: CCMA_XLSX_MIME_TYPE,
            data: buildCcmaXlsx({
              cuit: targetCuit,
              periodFrom: params.periodFrom,
              periodTo: params.periodTo,
              calculationDate,
              rows,
            }),
          });
        }
        if (pdf) {
          files.pdf = await context.saveArtifact({
            kind: CCMA_KINDS.pdf,
            fileName: `${baseName}.pdf`,
            mimeType: "application/pdf",
            data: pdf,
          });
        }
        return {
          targetCuit,
          periodFrom: params.periodFrom,
          periodTo: params.periodTo,
          calculationDate,
          rows: rows.length,
          files,
        };
      } finally {
        await popup.close().catch(() => undefined);
      }
    },
  });
}

export const ccma = createCcma();
