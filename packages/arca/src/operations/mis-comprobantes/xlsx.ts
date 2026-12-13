import { strToU8, zipSync } from "fflate";

import type { CellValue, ParsedComprobantes } from "./csv.ts";
import {
  CONTENT_TYPES_XML,
  ROOT_RELS_XML,
  STYLES_XML,
  WORKBOOK_RELS_XML,
  WORKBOOK_XML,
} from "./xlsx-template.ts";

export const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Cellxfs indexes of ARCA's stylesheet (stock DataTables Buttons).
const STYLE_BOLD = 2;
const STYLE_THOUSANDS = 64; // numFmt 4 "#,##0.00"
const STYLE_INTEGER = 65; // numFmt 1 "0"
const STYLE_DECIMAL = 66; // numFmt 2 "0.00"

/**
 * Descriptions read from the Mis Comprobantes page itself, by code. They are the
 * only source of descriptions: a code the page does not describe is written as
 * ARCA's CSV gives it, never from a list of ours.
 */
export interface PageDescriptions {
  comprobante?: Readonly<Record<string, string>>;
  document?: Readonly<Record<string, string>>;
}

export interface MisComprobantesXlsxInput {
  /** "Mis Comprobantes Recibidos - CUIT <cuit>" (no period). */
  title: string;
  parsed: ParsedComprobantes;
  descriptions?: PageDescriptions;
}

type ColumnRole = "date" | "comprobante" | "document" | "other";

/** Header label for comparisons: no accents, lowercase, single spaces. */
function normalize(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Amount columns: every decimal one but the exchange rate, which is not an amount. */
function isAmount(column: ParsedComprobantes["columns"][number]): boolean {
  return column.type === "decimal" && normalize(column.name) !== "tipo cambio";
}

/** Exact sum of decimal amounts: added as scaled integers, so 0.1 + 0.2 is 0.3. */
function exactSum(values: readonly number[]): number {
  const decimals = Math.max(0, ...values.map((value) => String(value).split(".")[1]?.length ?? 0));
  const scale = 10 ** decimals;
  const total = values.reduce((sum, value) => sum + Math.round(value * scale), 0);
  return total / scale;
}

/** How "#,##0.00" shows an amount, for column widths. */
function thousands(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function roleOf(name: string, type: string): ColumnRole {
  const normalized = normalize(name);
  if (type === "date") return "date";
  if (normalized === "tipo de comprobante") return "comprobante";
  if (normalized.startsWith("tipo doc.")) return "document";
  return "other";
}

/** ARCA's Excel header for a CSV column name; unknown names are kept. */
export function excelHeader(csvName: string): string {
  const name = csvName.trim();
  const normalized = normalize(name);
  if (normalized === "fecha de emision") return "Fecha";
  if (normalized === "tipo de comprobante") return "Tipo";
  if (normalized === "imp. neto gravado total") return "Neto Gravado Total";
  if (normalized === "imp. neto no gravado") return "Neto No Gravado";
  if (normalized === "imp. op. exentas") return "Op. Exentas";
  const grav = /^imp\. neto gravado iva (.+)$/.exec(normalized);
  if (grav) return `Neto Grav. IVA ${name.slice(name.length - grav[1]!.length)}`;
  return name;
}

function pageText(map: Readonly<Record<string, string>> | undefined, code: string) {
  const text = map?.[code]?.trim();
  return text !== undefined && text !== "" ? text : undefined;
}

function comprobanteText(code: string, descriptions: PageDescriptions | undefined): string {
  const page = pageText(descriptions?.comprobante, code);
  if (page === undefined) return code;
  return page.startsWith(`${code} - `) ? page : `${code} - ${page}`;
}

function documentText(code: string, descriptions: PageDescriptions | undefined): string {
  return pageText(descriptions?.document, code) ?? code;
}

/** How many distinct codes in the CSV the page described vs left as bare codes. */
export function countDescriptionSources(
  parsed: ParsedComprobantes,
  descriptions: PageDescriptions | undefined,
): { page: number; codeOnly: number } {
  const counts = { page: 0, codeOnly: 0 };
  parsed.columns.forEach((column, index) => {
    const role = roleOf(column.name, column.type);
    if (role !== "comprobante" && role !== "document") return;
    const map = role === "comprobante" ? descriptions?.comprobante : descriptions?.document;
    const codes = new Set(
      parsed.rows.map((row) => row[index]).filter((value) => value !== null && value !== undefined),
    );
    for (const code of codes) {
      if (pageText(map, String(code)) !== undefined) counts.page += 1;
      else counts.codeOnly += 1;
    }
  });
  return counts;
}

/** The string ARCA's table holds for a cell; null when the CSV cell is empty. */
function tableString(
  value: CellValue,
  column: ParsedComprobantes["columns"][number],
  descriptions: PageDescriptions | undefined,
): string | null {
  if (value === null) return null;
  const role = roleOf(column.name, column.type);
  if (role === "date") {
    const [year, month, day] = String(value).split("-");
    return `${day}/${month}/${year}`;
  }
  if (role === "comprobante") return comprobanteText(String(value), descriptions);
  if (role === "document") return documentText(String(value), descriptions);
  if (typeof value === "number") return String(value);
  // CAE and document numbers are numbers in ARCA's table; kept exact as text when
  // a double could not hold them.
  const normalized = normalize(column.name);
  if (normalized.startsWith("cod. autorizacion") || normalized.startsWith("nro. doc.")) {
    if (/^\d{1,15}$/.test(value)) return String(Number(value));
  }
  return value;
}

function escapeXml(value: string): string {
  return (
    value
      // oxlint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
  );
}

function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

function textCell(ref: string, value: string, style?: number): string {
  const s = style === undefined ? "" : ` s="${style}"`;
  return `<c t="inlineStr" r="${ref}"${s}><is><t>${escapeXml(value)}</t></is></c>`;
}

/** DataTables Buttons' cell typing: integers s=65, two decimals s=66, other numbers t="n". */
function dataCell(ref: string, value: string): string {
  if (/^-?\d+$/.test(value) && !/^0\d+/.test(value)) {
    return `<c r="${ref}" s="${STYLE_INTEGER}"><v>${value}</v></c>`;
  }
  if (/^-?\d+\.\d{2}$/.test(value) && !/^0\d/.test(value)) {
    return `<c r="${ref}" s="${STYLE_DECIMAL}"><v>${value}</v></c>`;
  }
  if (/^-?\d+(\.\d+)?$/.test(value) && !/^0\d/.test(value)) {
    return `<c t="n" r="${ref}"><v>${value}</v></c>`;
  }
  return textCell(ref, value);
}

/** DataTables' _excelColWidth: 1.3 x the longest value, 52 past 40, minimum 6. */
function columnWidth(header: string, values: readonly (string | null)[]): string {
  let max = header.length;
  if (max > 40) return "52";
  for (const value of values) {
    if (value === null) continue;
    const longest = Math.max(...value.split("\n").map((line) => line.length));
    if (longest > max) max = longest;
    if (max > 40) return "52";
  }
  const width = max * 1.3;
  return String(width > 6 ? width : 6);
}

/** First data row: totals in row 1, title in row 2, headers in row 3. */
const FIRST_DATA_ROW = 4;

/**
 * Builds our .xlsx from the parsed CSV: ARCA's own "Excel" export (DataTables
 * Buttons html5: same package parts, stylesheet, header names, cell typing and
 * column widths) with the accountants' changes only: the title is not merged, a
 * totals row on top sums every amount column, and amounts show thousands separator
 * and two decimals. Totals add every row as ARCA gives it: credit notes stay
 * positive and foreign-currency amounts are not converted. Inline strings, no
 * shared strings.
 */
export function buildMisComprobantesXlsx({
  title,
  parsed,
  descriptions,
}: MisComprobantesXlsxInput): Uint8Array {
  const headers = parsed.columns.map((column) => excelHeader(column.name));
  const amounts = parsed.columns.map(isAmount);
  const table = parsed.rows.map((row) =>
    row.map((value, index) => tableString(value, parsed.columns[index]!, descriptions)),
  );
  const lastDataRow = FIRST_DATA_ROW + parsed.rows.length - 1;
  const totals = parsed.columns.map((_, index) =>
    amounts[index]
      ? exactSum(
          parsed.rows.flatMap((row) => {
            const value = row[index];
            return typeof value === "number" ? [value] : [];
          }),
        )
      : null,
  );

  const cols = headers
    .map((name, index) => {
      const total = totals[index] ?? null;
      const values =
        total === null
          ? table.map((row) => row[index] ?? null)
          : [
              ...parsed.rows.map((row) => {
                const value = row[index];
                return typeof value === "number" ? thousands(value) : null;
              }),
              thousands(total),
            ];
      const width = columnWidth(name, values);
      return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
    })
    .join("");

  const rows: string[] = [];
  rows.push(
    `<row  r="1">${totals
      .flatMap((total, index) => {
        if (total === null) return [];
        const column = columnName(index);
        const formula = `SUM(${column}${FIRST_DATA_ROW}:${column}${lastDataRow})`;
        return [`<c r="${column}1" s="${STYLE_THOUSANDS}"><f>${formula}</f><v>${total}</v></c>`];
      })
      .join("")}</row>`,
  );
  rows.push(`<row  r="2">${textCell("A2", title)}</row>`);
  rows.push(
    `<row  r="3">${headers
      .map((name, index) => textCell(`${columnName(index)}3`, name, STYLE_BOLD))
      .join("")}</row>`,
  );
  table.forEach((row, rowIndex) => {
    const r = rowIndex + FIRST_DATA_ROW;
    const cells = row.flatMap((value, index) => {
      if (value === null) return [];
      const ref = `${columnName(index)}${r}`;
      return [
        amounts[index]
          ? `<c r="${ref}" s="${STYLE_THOUSANDS}"><v>${value}</v></c>`
          : dataCell(ref, value),
      ];
    });
    rows.push(`<row  r="${r}">${cells.join("")}</row>`);
  });

  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" mc:Ignorable="x14ac">' +
    `<cols >${cols}</cols><sheetData>${rows.join("")}</sheetData></worksheet>`;

  return zipSync(
    {
      "[Content_Types].xml": strToU8(CONTENT_TYPES_XML),
      "_rels/.rels": strToU8(ROOT_RELS_XML),
      "xl/_rels/workbook.xml.rels": strToU8(WORKBOOK_RELS_XML),
      "xl/workbook.xml": strToU8(WORKBOOK_XML),
      "xl/styles.xml": strToU8(STYLES_XML),
      "xl/worksheets/sheet1.xml": strToU8(sheet),
    },
    { level: 6 },
  );
}
