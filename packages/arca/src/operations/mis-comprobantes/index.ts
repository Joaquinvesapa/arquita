import { strFromU8, unzipSync } from "fflate";
import type { Page } from "playwright";

import { ArcaError } from "../../errors.ts";
import { defineOperation, type OperationContext, type SavedArtifact } from "../../operation.ts";
import { pause, STEP_PAUSE_MS } from "../../pacing.ts";
import { openPortalService } from "../../session/portal.ts";
import {
  csvHeaderNames,
  parseMisComprobantesCsv,
  PARSER_VERSION,
  type CsvLayout,
  type ParsedComprobantes,
} from "./csv.ts";
import {
  MIS_COMPROBANTES_KINDS,
  misComprobantesParamsSchema,
  type MisComprobantesKind,
  type MisComprobantesParams,
} from "./params.ts";
import {
  buildMisComprobantesXlsx,
  countDescriptionSources,
  XLSX_MIME_TYPE,
  type PageDescriptions,
} from "./xlsx.ts";

export const MIS_COMPROBANTES_OPERATION = "mis-comprobantes";

export {
  buenosAiresToday,
  MAX_PERIOD_DAYS,
  MIS_COMPROBANTES_KINDS,
  misComprobantesParamsSchema,
  PERIOD_MESSAGES,
  validateMisComprobantesPeriod,
  type MisComprobantesKind,
  type MisComprobantesParams,
  type PeriodIssue,
} from "./params.ts";
export { PARSER_VERSION } from "./csv.ts";

const PICKER_FORM = 'form[name="seleccionaEmpresaForm"]';
const PICKER_CARD = "a.hoverazul";
const KIND_PAGES: Record<MisComprobantesKind, string> = {
  emitidos: "comprobantesEmitidos.do",
  recibidos: "comprobantesRecibidos.do",
};
const KIND_TITLES: Record<MisComprobantesKind, string> = {
  emitidos: "Emitidos",
  recibidos: "Recibidos",
};
/** Largest CSV we accept after unzipping (a year of comprobantes is a few MB). */
const MAX_CSV_BYTES = 50 * 1024 * 1024;

export interface MisComprobantesKindResult {
  /** Null when the CSV could not be parsed (see `warning`). */
  count: number | null;
  /** Null when the query had no results: there was nothing to download. */
  csvFile: SavedArtifact | null;
  /** Null when there was nothing to download or the CSV could not be parsed. */
  xlsxFile: SavedArtifact | null;
  /** Layout the parser detected in ARCA's CSV (absent when it was not parsed). */
  layout?: CsvLayout;
  /** ARCA's CSV is saved but could not be parsed: no .xlsx was generated. */
  warning?: "EXPORT_FORMAT_CHANGED";
}

export interface MisComprobantesResult {
  targetCuit: string;
  parserVersion: string;
  kinds: Partial<Record<MisComprobantesKind, MisComprobantesKindResult>>;
}

export interface MisComprobantesOptions {
  /** Budget for each navigation, wait and download. */
  timeoutMs?: number;
  /** Pause between page transitions; defaults to a random 1.5-4 s. */
  pauseBetweenSteps?: (signal: AbortSignal) => Promise<void>;
}

const unexpected = (message: string) => new ArcaError("UNEXPECTED_PAGE", message);

const digits = (value: string): string => value.replace(/\D/g, "");

/** "2026-11-30" -> "30/11/2026". Input is already validated by the params schema. */
function toArcaDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/** The CSV inside ARCA's ZIP. Anything else (not a ZIP, no CSV, several) is a layout change. */
export function extractCsv(zip: Uint8Array): string {
  try {
    const entries = Object.values(
      unzipSync(zip, {
        filter: (file) =>
          file.name.toLowerCase().endsWith(".csv") && file.originalSize <= MAX_CSV_BYTES,
      }),
    );
    if (entries.length === 1) return strFromU8(entries[0]!);
  } catch {
    // Falls through: not a readable ZIP.
  }
  throw new ArcaError("EXPORT_FORMAT_CHANGED", "ARCA cambió el formato del archivo descargado");
}

/**
 * Downloads "Mis Comprobantes" (emitidos and/or recibidos) for the job's target
 * person and period: service popup from the portal, person picker when ARCA
 * shows it, safety check on who ARCA is acting for, then ARCA's CSV export per
 * kind plus our own .xlsx.
 *
 * Logs never carry CUITs, names, amounts or page text. Factory so tests can
 * shorten the budgets and skip the pauses.
 */
export function createMisComprobantes(options: MisComprobantesOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const pauseStep =
    options.pauseBetweenSteps ??
    ((signal: AbortSignal) => pause(STEP_PAUSE_MS.min, STEP_PAUSE_MS.max, signal));

  /** Waits for `selector` to be visible; a timeout means ARCA changed or is slow. */
  async function waitVisible(page: Page, selector: string, what: string): Promise<void> {
    try {
      await page.locator(selector).first().waitFor({ state: "visible", timeout: timeoutMs });
    } catch {
      throw unexpected(`ARCA no mostró ${what}`);
    }
  }

  const openServicePopup = ({ page, signal }: OperationContext) =>
    openPortalService(page, {
      serviceId: "mcmp",
      serviceLabel: "Mis Comprobantes",
      timeoutMs,
      pauseStep,
      signal,
    });

  /** Clicks the picker card whose CUIT is the target. Never stores the positional index. */
  async function pickPerson(popup: Page, targetCuit: string): Promise<void> {
    const cards = popup.locator(`${PICKER_FORM} ${PICKER_CARD}`);
    const texts = await cards.allTextContents();
    const index = texts.findIndex((text) => {
      const match = /(\d{2})-(\d{8})-(\d)/.exec(text);
      return match !== null && digits(match[0]) === targetCuit;
    });
    if (index < 0) {
      throw new ArcaError(
        "PERSON_NOT_AVAILABLE",
        "ARCA no lista a esta persona para Mis Comprobantes",
      );
    }
    await cards.nth(index).click({ timeout: timeoutMs });
  }

  /** Safety check: ARCA must be acting for the target before any query or download. */
  async function assertRepresenting(popup: Page, targetCuit: string): Promise<void> {
    let text: string;
    try {
      text = await popup.locator(".navbar").first().innerText({ timeout: timeoutMs });
    } catch {
      throw unexpected("ARCA no mostró a quién representa el ingreso");
    }
    const match = /REPRESENTANDO A:[\s\S]*?\[(\d{2}-\d{8}-\d)\]/i.exec(text);
    if (!match) throw unexpected("ARCA no mostró a quién representa el ingreso");
    if (digits(match[1]!) !== targetCuit) {
      throw new ArcaError(
        "WRONG_PERSON",
        "ARCA está operando sobre otra persona: no se descargó nada",
      );
    }
  }

  async function openKindPage(popup: Page, kind: MisComprobantesKind): Promise<void> {
    const path = KIND_PAGES[kind];
    const link = popup.locator(`a[href="${path}"]`).first();
    try {
      if ((await link.count()) > 0) {
        await Promise.all([
          popup.waitForURL((url) => url.pathname.endsWith(path), { timeout: timeoutMs }),
          link.click({ timeout: timeoutMs }),
        ]);
      } else {
        await popup.goto(new URL(path, popup.url()).toString(), {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        });
      }
    } catch {
      throw unexpected("ARCA no abrió la pantalla de comprobantes");
    }
    await waitVisible(popup, "#fechaEmision", "el selector de fechas");
  }

  async function setPeriod(popup: Page, dateFrom: string, dateTo: string): Promise<void> {
    const from = toArcaDate(dateFrom);
    const to = toArcaDate(dateTo);
    // The values are schema-validated YYYY-MM-DD strings, safe to embed.
    const applied = await popup.evaluate(`(() => {
      const picker = jQuery("#fechaEmision").data("daterangepicker");
      if (!picker) return false;
      picker.setStartDate(${JSON.stringify(from)});
      picker.setEndDate(${JSON.stringify(to)});
      jQuery("#fechaEmision").trigger("apply.daterangepicker", [picker]);
      return true;
    })()`);
    const value = applied ? await popup.locator("#fechaEmision").inputValue() : "";
    if (value.replace(/\s+/g, " ").trim() !== `${from} - ${to}`) {
      throw unexpected("ARCA no aceptó el período");
    }
  }

  async function assertQueriedPerson(popup: Page, targetCuit: string): Promise<void> {
    const select = popup.locator("#cuitConsultada");
    try {
      const value = await select.inputValue({ timeout: timeoutMs });
      const label = await select.locator("option:checked").textContent({ timeout: timeoutMs });
      if (digits(value) === targetCuit || digits(label ?? "") === targetCuit) return;
    } catch {
      throw unexpected("ARCA no mostró la persona consultada");
    }
    throw new ArcaError(
      "WRONG_PERSON",
      "ARCA está operando sobre otra persona: no se descargó nada",
    );
  }

  /** Waits for the results tab: "results" with rows, or "empty" for zero results. */
  async function awaitOutcome(popup: Page, signal: AbortSignal): Promise<"results" | "empty"> {
    const csvButton = popup.locator('button[title="Exportar como CSV"]').first();
    const deadline = Date.now() + timeoutMs;
    let emptySince: number | undefined;
    while (Date.now() < deadline) {
      signal.throwIfAborted();
      if (await popup.getByText("Filtro Aplicado").first().isVisible()) {
        const info = popup.locator(".dataTables_info").first();
        const infoText = (await info.count()) > 0 ? ((await info.textContent()) ?? "") : "";
        const total = /de un total de (\d+)/.exec(infoText);
        const emptyRow = (await popup.locator(".dataTables_empty").count()) > 0;
        const isEmpty = emptyRow || (total !== null && Number(total[1]) === 0);
        if (isEmpty) {
          // Unverified live: require the signal to hold for a second so a table
          // that has not loaded yet is not mistaken for zero results.
          emptySince ??= Date.now();
          if (Date.now() - emptySince >= 1_000) return "empty";
        } else {
          emptySince = undefined;
          if (await csvButton.isVisible()) return "results";
        }
      }
      await popup.waitForTimeout(250);
    }
    throw unexpected("ARCA no mostró el resultado de la consulta");
  }

  async function downloadCsvZip(popup: Page): Promise<Uint8Array> {
    // Registered before the click, read before the context closes.
    const pending = popup.waitForEvent("download", { timeout: timeoutMs });
    pending.catch(() => undefined);
    await popup.locator('button[title="Exportar como CSV"]').first().click({ timeout: timeoutMs });
    let download;
    try {
      download = await pending;
    } catch {
      throw unexpected("ARCA no entregó el archivo de comprobantes");
    }
    if ((await download.failure()) !== null) {
      throw new ArcaError(
        "ARCA_UNAVAILABLE",
        "ARCA no pudo entregar el archivo, se va a reintentar",
      );
    }
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      size += chunk.byteLength;
      if (size > MAX_CSV_BYTES)
        throw new ArcaError("EXPORT_FORMAT_CHANGED", "ARCA entregó un archivo demasiado grande");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  /**
   * ARCA's own wording for the codes in the CSV, read from the kind page: the
   * `#tipoComprobante` options and mcmp.js's `descTipoComprobante` / `descTipoDoc`.
   * Anything unavailable is simply absent and the Excel keeps ARCA's bare code.
   */
  async function readPageDescriptions(
    popup: Page,
    parsed: ParsedComprobantes,
  ): Promise<PageDescriptions> {
    const distinct = (match: (name: string) => boolean): string[] => {
      const found = new Set<string>();
      parsed.columns.forEach((column, index) => {
        if (!match(column.name.toLowerCase())) return;
        for (const row of parsed.rows) {
          const value = row[index];
          if (value !== null && value !== undefined && /^\d{1,5}$/.test(String(value))) {
            found.add(String(value));
          }
        }
      });
      return [...found];
    };
    const comprobanteCodes = distinct((name) => name === "tipo de comprobante");
    const documentCodes = distinct((name) => name.startsWith("tipo doc."));
    try {
      // Codes are digit-only strings, safe to embed.
      const read = await popup.evaluate<{
        options: Record<string, string>;
        comprobante: Record<string, string>;
        document: Record<string, string>;
      }>(`(() => {
        const out = { options: {}, comprobante: {}, document: {} };
        const text = (fn, code) => {
          for (const arg of [Number(code), code]) {
            try {
              const value = fn(arg);
              if (typeof value === "string" && value.trim() !== "" && value.trim() !== code) {
                return value.trim();
              }
            } catch {}
          }
          return undefined;
        };
        for (const option of document.querySelectorAll("#tipoComprobante option")) {
          const label = (option.textContent || "").trim();
          if (/^\\d+$/.test(option.value) && label !== "") out.options[option.value] = label;
        }
        for (const code of ${JSON.stringify(comprobanteCodes)}) {
          const value = typeof window.descTipoComprobante === "function"
            ? text(window.descTipoComprobante, code) : undefined;
          if (value !== undefined) out.comprobante[code] = value;
        }
        for (const code of ${JSON.stringify(documentCodes)}) {
          const value = typeof window.descTipoDoc === "function"
            ? text(window.descTipoDoc, code) : undefined;
          if (value !== undefined) out.document[code] = value;
        }
        return out;
      })()`);
      // The page's own function wins over the dropdown label for the same code.
      return {
        comprobante: { ...read.options, ...read.comprobante },
        document: read.document,
      };
    } catch {
      return {};
    }
  }

  async function downloadKind(
    context: OperationContext,
    popup: Page,
    kind: MisComprobantesKind,
    params: MisComprobantesParams,
    targetCuit: string,
  ): Promise<MisComprobantesKindResult> {
    const { signal } = context;
    await pauseStep(signal);
    await openKindPage(popup, kind);
    context.log(`page opened: ${kind}`);
    await assertRepresenting(popup, targetCuit);
    await assertQueriedPerson(popup, targetCuit);
    await setPeriod(popup, params.dateFrom, params.dateTo);
    await pauseStep(signal);
    await popup.locator("#buscarComprobantes").click({ timeout: timeoutMs });
    if ((await awaitOutcome(popup, signal)) === "empty") {
      context.log(`no results: ${kind}`);
      return { count: 0, csvFile: null, xlsxFile: null };
    }
    await pauseStep(signal);
    const csv = extractCsv(await downloadCsvZip(popup));
    let parsed: ParsedComprobantes | null = null;
    try {
      parsed = parseMisComprobantesCsv(csv);
      context.log(`downloaded: ${kind}, ${parsed.rows.length} rows`);
    } catch (error) {
      if (!(error instanceof ArcaError) || error.code !== "EXPORT_FORMAT_CHANGED") throw error;
      // Header labels are fixed ARCA text; cell values are never logged.
      context.log(`downloaded: ${kind}, unparsed; header: ${csvHeaderNames(csv).join(" | ")}`);
    }

    const baseName = `mis-comprobantes_${targetCuit}_${kind}_${params.dateFrom}_${params.dateTo}`;
    const title = `Mis Comprobantes ${KIND_TITLES[kind]} - CUIT ${targetCuit}`;
    const csvFile = await context.saveArtifact({
      kind: `mis-comprobantes-${kind}-csv`,
      fileName: `${baseName}.csv`,
      mimeType: "text/csv",
      data: new TextEncoder().encode(csv),
    });
    // ARCA's CSV is always kept; our Excel only exists when we could read it.
    if (parsed === null) {
      return { count: null, csvFile, xlsxFile: null, warning: "EXPORT_FORMAT_CHANGED" };
    }
    const descriptions = await readPageDescriptions(popup, parsed);
    const sources = countDescriptionSources(parsed, descriptions);
    context.log(`descriptions: ${sources.page} from page, ${sources.codeOnly} code only`);
    const xlsxFile = await context.saveArtifact({
      kind: `mis-comprobantes-${kind}-xlsx`,
      fileName: `${baseName}.xlsx`,
      mimeType: XLSX_MIME_TYPE,
      data: buildMisComprobantesXlsx({ title, parsed, descriptions }),
    });
    return { count: parsed.rows.length, csvFile, xlsxFile, layout: parsed.layout };
  }

  return defineOperation<MisComprobantesParams, MisComprobantesResult>({
    id: MIS_COMPROBANTES_OPERATION,
    label: "Descargar Mis Comprobantes",
    description:
      "Descarga los comprobantes emitidos o recibidos de una persona en Mis Comprobantes para un período, en el CSV de ARCA y en Excel.",
    paramsSchema: misComprobantesParamsSchema,
    // No vencimiento: 6 months (183 days) after the download (S8).
    retention: Object.fromEntries(
      MIS_COMPROBANTES_KINDS.flatMap((kind) =>
        (["csv", "xlsx"] as const).map(
          (format) =>
            [`mis-comprobantes-${kind}-${format}`, { from: "created", days: 183 }] as const,
        ),
      ),
    ),
    async run(context, params) {
      const targetCuit = digits(context.target.cuit);
      const popup = await openServicePopup(context);
      try {
        context.log("service opened");
        const picker = popup.locator(PICKER_FORM);
        const menu = popup.locator(`a[href="${KIND_PAGES.emitidos}"]`);
        try {
          await picker.or(menu).first().waitFor({ state: "visible", timeout: timeoutMs });
        } catch {
          throw unexpected("Mis Comprobantes mostró una pantalla desconocida");
        }
        if ((await picker.count()) > 0) {
          await pauseStep(context.signal);
          await pickPerson(popup, targetCuit);
          await waitVisible(popup, `a[href="${KIND_PAGES.emitidos}"]`, "el menú de comprobantes");
          context.log("person selected");
        }
        await assertRepresenting(popup, targetCuit);

        const kinds: MisComprobantesResult["kinds"] = {};
        for (const kind of MIS_COMPROBANTES_KINDS) {
          if (!params.kinds.includes(kind)) continue;
          kinds[kind] = await downloadKind(context, popup, kind, params, targetCuit);
        }
        return { targetCuit, parserVersion: PARSER_VERSION, kinds };
      } finally {
        await popup.close().catch(() => undefined);
      }
    },
  });
}

export const misComprobantes = createMisComprobantes();
