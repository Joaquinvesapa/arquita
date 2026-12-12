import { strToU8, zipSync } from "fflate";

import { ccmaPeriodLabel } from "./params.ts";
import type { CcmaGroup } from "./parse.ts";

export const CCMA_XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const CCMA_SHEET_NAME = "Por período";

export interface CcmaXlsxInput {
  /** 11 digits. */
  cuit: string;
  /** YYYY-MM. */
  periodFrom: string;
  periodTo: string;
  /** Fecha de cálculo, YYYY-MM-DD. */
  calculationDate: string;
  /** ARCA's (período, impuesto) groups, in ARCA's order. */
  rows: readonly CcmaGroup[];
}

/** Totals in row 1, title in row 2, headers in row 3, data from row 4 (S4). */
const TOTALS_ROW = 1;
const TITLE_ROW = 2;
const HEADER_ROW = 3;
const FIRST_DATA_ROW = 4;
/** Built-in number format "#,##0.00". */
const THOUSANDS = 4;

// Approved sample v2 (S5): app colors, fonts that ship with the app (SIL OFL).
const COLOR = {
  headerFill: "FF5652D9",
  headerText: "FFFDFBFF",
  totalsFill: "FFF0EAFB",
  bandA: "FFF8F5FF",
  bandB: "FFFDFBFF",
  grid: "FFE2D9F2",
  negative: "FFB3261E",
  positive: "FF357A54",
} as const;

const FONTS = [
  '<font><sz val="10"/><name val="Inter"/><family val="2"/></font>',
  `<font><b/><sz val="10"/><color rgb="${COLOR.headerText}"/><name val="Inter"/><family val="2"/></font>`,
  '<font><b/><sz val="13"/><name val="Source Serif 4"/><family val="1"/></font>',
  '<font><sz val="10"/><name val="IBM Plex Mono"/><family val="3"/></font>',
  '<font><b/><sz val="10"/><name val="IBM Plex Mono"/><family val="3"/></font>',
  `<font><b/><sz val="10"/><color rgb="${COLOR.negative}"/><name val="IBM Plex Mono"/><family val="3"/></font>`,
  `<font><b/><sz val="10"/><color rgb="${COLOR.positive}"/><name val="IBM Plex Mono"/><family val="3"/></font>`,
  '<font><b/><sz val="10"/><name val="Inter"/><family val="2"/></font>',
] as const;
const FONT = {
  text: 0,
  header: 1,
  title: 2,
  mono: 3,
  monoBold: 4,
  negative: 5,
  positive: 6,
  bold: 7,
};

const solid = (rgb: string) =>
  `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
const FILLS = [
  '<fill><patternFill patternType="none"/></fill>',
  '<fill><patternFill patternType="gray125"/></fill>',
  solid(COLOR.headerFill),
  solid(COLOR.totalsFill),
  solid(COLOR.bandA),
  solid(COLOR.bandB),
];
const FILL = { none: 0, header: 2, totals: 3, bandA: 4, bandB: 5 };

const thin = (side: string) => `<${side} style="thin"><color rgb="${COLOR.grid}"/></${side}>`;
const BORDERS = [
  "<border><left/><right/><top/><bottom/><diagonal/></border>",
  `<border>${thin("left")}${thin("right")}${thin("top")}${thin("bottom")}<diagonal/></border>`,
];

type Align = "none" | "header" | "center" | "cell";

/** Collects the cellXfs the sheet uses; index 0 is the default style. */
class Styles {
  private readonly xfs: string[] = [];
  private readonly index = new Map<string, number>();

  constructor() {
    this.get(FONT.text, FILL.none, 0, 0, "none");
  }

  get(font: number, fill: number, border: number, numFmt: number, align: Align): number {
    const key = `${font}|${fill}|${border}|${numFmt}|${align}`;
    const known = this.index.get(key);
    if (known !== undefined) return known;
    const alignment =
      align === "header"
        ? '<alignment horizontal="center" vertical="center" wrapText="1"/>'
        : align === "center"
          ? '<alignment vertical="center"/>'
          : align === "cell"
            ? '<alignment horizontal="center" vertical="center"/>'
            : "";
    const attrs = `numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${numFmt ? ' applyNumberFormat="1"' : ""}${alignment ? ' applyAlignment="1"' : ""}`;
    this.xfs.push(alignment ? `<xf ${attrs}>${alignment}</xf>` : `<xf ${attrs}/>`);
    this.index.set(key, this.xfs.length - 1);
    return this.xfs.length - 1;
  }

  xml(): string {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<fonts count="${FONTS.length}">${FONTS.join("")}</fonts>` +
      `<fills count="${FILLS.length}">${FILLS.join("")}</fills>` +
      `<borders count="${BORDERS.length}">${BORDERS.join("")}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>"
    );
  }
}

function escapeXml(value: string): string {
  return (
    value
      // oxlint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

/** How "#,##0.00" shows an amount, for column widths. */
const formatted = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Exact sum: amounts have two decimals, so they are added as cents. */
const exactSum = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;

const subconceptoLabel = (code: string) =>
  code === "019" ? "Capital 019" : code === "051" ? "Intereses 051" : `Subcpto ${code}`;

const cuitLabel = (cuit: string) => `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;

const dateLabel = (iso: string) => iso.split("-").toReversed().join("/");

interface Column {
  header: string;
  kind: "text" | "amount" | "saldo";
  value: (row: CcmaGroup) => string | number | null;
}

/** Mono digits are wider than Inter's average character. */
const MONO_FACTOR = 1.2;
const PADDING = 3;

/**
 * Builds the CCMA Excel (S4-S5): one sheet «Por período», one row per (período, impuesto) with a
 * Debe/Haber pair per subconcepto present (sorted by code) and ARCA's saldo. Hand-written OOXML
 * with inline strings, zipped with fflate.
 */
export function buildCcmaXlsx(input: CcmaXlsxInput): Uint8Array {
  const codes = [...new Set(input.rows.flatMap((row) => Object.keys(row.subconceptos)))].toSorted();
  const columns: Column[] = [
    { header: "Período", kind: "text", value: (row) => row.period },
    { header: "Impuesto", kind: "text", value: (row) => row.impuesto },
    { header: "Concepto", kind: "text", value: (row) => row.concepto },
    ...codes.flatMap((code): Column[] =>
      (["debe", "haber"] as const).map((side) => ({
        header: `${subconceptoLabel(code)}\n${side === "debe" ? "Debe" : "Haber"}`,
        kind: "amount",
        value: (row) => row.subconceptos[code]?.[side] ?? null,
      })),
    ),
    { header: "Saldo", kind: "saldo", value: (row) => row.saldo },
  ];
  const last = columnName(columns.length - 1);
  const lastDataRow = FIRST_DATA_ROW + input.rows.length - 1;
  const sumEnd = Math.max(lastDataRow, FIRST_DATA_ROW);
  const styles = new Styles();
  const amountFont = (column: Column, value: number | null) =>
    column.kind === "amount"
      ? FONT.mono
      : value !== null && value < 0
        ? FONT.negative
        : value !== null && value > 0
          ? FONT.positive
          : FONT.monoBold;

  const totals = columns.map((column) =>
    column.kind === "text"
      ? null
      : exactSum(
          input.rows.flatMap((row) => {
            const value = column.value(row);
            return typeof value === "number" ? [value] : [];
          }),
        ),
  );

  const rows: string[] = [];
  // Row 1: totals of the visible (filtered) rows.
  rows.push(
    `<row r="${TOTALS_ROW}">${columns
      .map((column, index) => {
        const ref = `${columnName(index)}${TOTALS_ROW}`;
        const total = totals[index] ?? null;
        if (total === null) {
          const s = styles.get(FONT.bold, FILL.totals, 1, 0, "center");
          return index === 0
            ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t>Totales</t></is></c>`
            : `<c r="${ref}" s="${s}"/>`;
        }
        const font = column.kind === "amount" ? FONT.monoBold : amountFont(column, total);
        const s = styles.get(font, FILL.totals, 1, THOUSANDS, "none");
        const col = columnName(index);
        return `<c r="${ref}" s="${s}"><f>SUBTOTAL(9,${col}${FIRST_DATA_ROW}:${col}${sumEnd})</f><v>${total}</v></c>`;
      })
      .join("")}</row>`,
  );
  // Row 2: title, merged across the table.
  const title = `CCMA · Cuenta corriente de monotributistas y autónomos — CUIT ${cuitLabel(input.cuit)} · Períodos ${ccmaPeriodLabel(input.periodFrom)} a ${ccmaPeriodLabel(input.periodTo)} · Fecha de cálculo ${dateLabel(input.calculationDate)}`;
  rows.push(
    `<row r="${TITLE_ROW}" ht="22" customHeight="1"><c r="A${TITLE_ROW}" s="${styles.get(FONT.title, FILL.none, 0, 0, "center")}" t="inlineStr"><is><t>${escapeXml(title)}</t></is></c></row>`,
  );
  // Row 3: two-line headers.
  const headerStyle = styles.get(FONT.header, FILL.header, 1, 0, "header");
  rows.push(
    `<row r="${HEADER_ROW}" ht="30" customHeight="1">${columns
      .map(
        (column, index) =>
          `<c r="${columnName(index)}${HEADER_ROW}" s="${headerStyle}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(column.header)}</t></is></c>`,
      )
      .join("")}</row>`,
  );
  // Data rows, banded per período.
  let band = -1;
  let previousPeriod: string | undefined;
  input.rows.forEach((row, rowIndex) => {
    if (row.period !== previousPeriod) band += 1;
    previousPeriod = row.period;
    const fill = band % 2 === 0 ? FILL.bandA : FILL.bandB;
    const r = FIRST_DATA_ROW + rowIndex;
    const cells = columns.map((column, index) => {
      const ref = `${columnName(index)}${r}`;
      const value = column.value(row);
      if (column.kind === "text") {
        const s = styles.get(FONT.text, fill, 1, 0, "cell");
        return `<c r="${ref}" s="${s}" t="inlineStr"><is><t>${escapeXml(String(value ?? ""))}</t></is></c>`;
      }
      const amount = typeof value === "number" ? value : null;
      const s = styles.get(amountFont(column, amount), fill, 1, THOUSANDS, "none");
      return amount === null
        ? `<c r="${ref}" s="${s}"/>`
        : `<c r="${ref}" s="${s}"><v>${amount}</v></c>`;
    });
    rows.push(`<row r="${r}">${cells.join("")}</row>`);
  });

  const cols = columns
    .map((column, index) => {
      const headerWidth = Math.max(...column.header.split("\n").map((line) => line.length));
      let valueWidth = 0;
      if (column.kind === "text") {
        valueWidth = Math.max(
          index === 0 ? "Totales".length : 0,
          ...input.rows.map((row) => String(column.value(row) ?? "").length),
        );
      } else {
        const values = [
          ...input.rows.map((row) => column.value(row)),
          totals[index] ?? null,
        ].flatMap((value) => (typeof value === "number" ? [formatted(value).length] : []));
        valueWidth = Math.max(0, ...values) * MONO_FACTOR;
      }
      const width = Math.round((Math.max(headerWidth, valueWidth) + PADDING) * 100) / 100;
      return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
    })
    .join("");

  const filterRef = `A${HEADER_ROW}:${last}${Math.max(lastDataRow, HEADER_ROW)}`;
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    `<dimension ref="A1:${last}${Math.max(lastDataRow, HEADER_ROW)}"/>` +
    '<sheetViews><sheetView showGridLines="0" tabSelected="1" workbookViewId="0">' +
    '<pane xSplit="3" ySplit="3" topLeftCell="D4" activePane="bottomRight" state="frozen"/>' +
    '<selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="D4" sqref="D4"/>' +
    "</sheetView></sheetViews>" +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    `<cols>${cols}</cols><sheetData>${rows.join("")}</sheetData>` +
    `<autoFilter ref="${filterRef}"/>` +
    `<mergeCells count="1"><mergeCell ref="A${TITLE_ROW}:${last}${TITLE_ROW}"/></mergeCells>` +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
    "</worksheet>";

  const sheetRef = `'${CCMA_SHEET_NAME}'`;
  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${CCMA_SHEET_NAME}" sheetId="1" r:id="rId1"/></sheets>` +
    "<definedNames>" +
    `<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${sheetRef}!$A$${HEADER_ROW}:$${last}$${Math.max(lastDataRow, HEADER_ROW)}</definedName>` +
    `<definedName name="_xlnm.Print_Titles" localSheetId="0">${sheetRef}!$${HEADER_ROW}:$${HEADER_ROW}</definedName>` +
    "</definedNames></workbook>";

  return zipSync(
    {
      "[Content_Types].xml": strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      ),
      "_rels/.rels": strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      ),
      "xl/workbook.xml": strToU8(workbook),
      "xl/styles.xml": strToU8(styles.xml()),
      "xl/worksheets/sheet1.xml": strToU8(sheet),
    },
    { level: 6 },
  );
}
