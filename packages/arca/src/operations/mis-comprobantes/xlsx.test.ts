import { createHash } from "node:crypto";

import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";

import { V1_HEADERS, parseMisComprobantesCsv } from "./csv.ts";
import { buildMisComprobantesXlsx, countDescriptionSources } from "./xlsx.ts";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// Hashes of the template parts of ARCA's own export (generic, no client data).
const TEMPLATE_HASHES: Record<string, string> = {
  "[Content_Types].xml": "182eea8686dc027f2fb40da3655410d3c0d3064dfda2788cf578f7ef50fce132",
  "_rels/.rels": "f2f3948a1b6f661f2a5169a86b7029166acd4b79d7abfd37fa2b646fe302bfd6",
  "xl/_rels/workbook.xml.rels": "2cc71db7dd87e6e83c47b55febb9df59413ea399d88c252b783026fcc890dd38",
  "xl/workbook.xml": "481df30774b53e9b1717b717e3028e24ca87ba6aaf6c57130990d7e16a96c910",
  "xl/styles.xml": "4fd48c88023e36b0efcdae18d845e871a3a04d32f1144f35a80fa701e6f3c527",
};

const EXCEL_HEADERS = [
  "Fecha",
  "Tipo",
  "Punto de Venta",
  "Número Desde",
  "Número Hasta",
  "Cód. Autorización",
  "Tipo Doc. Emisor",
  "Nro. Doc. Emisor",
  "Denominación Emisor",
  "Tipo Doc. Receptor",
  "Nro. Doc. Receptor",
  "Tipo Cambio",
  "Moneda",
  "Neto Grav. IVA 0%",
  "IVA 2,5%",
  "Neto Grav. IVA 2,5%",
  "IVA 5%",
  "Neto Grav. IVA 5%",
  "IVA 10,5%",
  "Neto Grav. IVA 10,5%",
  "IVA 21%",
  "Neto Grav. IVA 21%",
  "IVA 27%",
  "Neto Grav. IVA 27%",
  "Neto Gravado Total",
  "Neto No Gravado",
  "Op. Exentas",
  "Otros Tributos",
  "Total IVA",
  "Imp. Total",
];

const header = V1_HEADERS.map((name) => `"${name}"`).join(";");

function recibidosRow(overrides: Record<number, string> = {}): string {
  const cells = Array.from({ length: 30 }, () => "0,00");
  Object.assign(cells, {
    0: "2026-01-02",
    1: "6",
    2: "5",
    3: "123",
    4: "123",
    5: "76014348073555",
    6: "80",
    7: "30111111118",
    8: "Proveedor <Test> & Co",
    9: "",
    10: "20222222223",
    11: "1,00",
    12: "$",
    28: "17182,50",
    29: "14406,12",
    ...overrides,
  });
  return cells.join(";");
}

function build(csv: string, extra: Partial<Parameters<typeof buildMisComprobantesXlsx>[0]> = {}) {
  const files = unzipSync(
    buildMisComprobantesXlsx({
      title: "Mis Comprobantes Recibidos - CUIT 20999999995",
      parsed: parseMisComprobantesCsv(csv),
      ...extra,
    }),
  );
  return { files, sheet: strFromU8(files["xl/worksheets/sheet1.xml"]!) };
}

// What ARCA's mcmp page describes for the codes of recibidosRow().
const PAGE_DESCRIPTIONS = {
  comprobante: { "6": "Factura B", "8": "Nota de Crédito B" },
  document: { "80": "CUIT" },
};

describe("buildMisComprobantesXlsx", () => {
  const { files, sheet } = build(`${header}\n${recibidosRow()}\n`, {
    descriptions: PAGE_DESCRIPTIONS,
  });

  it("writes exactly ARCA's six package parts, the template ones byte-identical", () => {
    expect(Object.keys(files).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    for (const [name, hash] of Object.entries(TEMPLATE_HASHES)) {
      expect([name, sha256(files[name]!)]).toEqual([name, hash]);
    }
    expect(strFromU8(files["xl/workbook.xml"]!)).toContain('<sheet name="Sheet1"');
  });

  it("writes ARCA's sheet root, namespaces and double-spaced tags", () => {
    expect(
      sheet.startsWith(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" mc:Ignorable="x14ac"><cols >',
      ),
    ).toBe(true);
    expect(sheet).toContain('<sheetData><row  r="1">');
    expect(sheet.endsWith("</sheetData></worksheet>")).toBe(true);
  });

  it("has no merged cells and the plain title in row 2, without a period", () => {
    expect(sheet).not.toContain("mergeCell");
    expect(sheet).toContain(
      '<row  r="2"><c t="inlineStr" r="A2"><is><t>Mis Comprobantes Recibidos - CUIT 20999999995</t></is></c></row>',
    );
  });

  it("writes ARCA's 30 header names in CSV order, bold, in row 3", () => {
    const row3 = /<row  r="3">(.*?)<\/row>/.exec(sheet)![1]!;
    const names = [
      ...row3.matchAll(/<c t="inlineStr" r="[A-Z]+3" s="2"><is><t>(.*?)<\/t><\/is><\/c>/g),
    ].map((match) => match[1]);
    expect(names).toEqual(EXCEL_HEADERS);
  });

  it("writes integers and texts the DataTables way from row 4", () => {
    expect(sheet).toContain('<c t="inlineStr" r="A4"><is><t>02/01/2026</t></is></c>');
    expect(sheet).toContain('<c t="inlineStr" r="B4"><is><t>6 - Factura B</t></is></c>');
    expect(sheet).toContain('<c r="C4" s="65"><v>5</v></c>');
    expect(sheet).toContain('<c r="F4" s="65"><v>76014348073555</v></c>');
    expect(sheet).toContain('<c t="inlineStr" r="G4"><is><t>CUIT</t></is></c>');
    expect(sheet).toContain("<is><t>Proveedor &lt;Test&gt; &amp; Co</t></is>");
    expect(sheet).toContain('<c r="L4" s="65"><v>1</v></c>');
  });

  it("formats every amount with thousands separator and two decimals, integers too", () => {
    expect(sheet).toContain('<c r="N4" s="64"><v>0</v></c>');
    expect(sheet).toContain('<c r="AC4" s="64"><v>17182.5</v></c>');
    expect(sheet).toContain('<c r="AD4" s="64"><v>14406.12</v></c>');
  });

  it("leaves Tipo Cambio as ARCA types it, without the amount format", () => {
    const { sheet: dollars } = build(`${header}\n${recibidosRow({ 11: "1455,50", 12: "DOL" })}\n`);
    expect(dollars).toContain('<c t="n" r="L4"><v>1455.5</v></c>');
  });

  it("omits empty cells", () => {
    expect(sheet).not.toContain('r="J4"');
  });

  it("adds a totals row 1 with a SUM per amount column and its value", () => {
    const { sheet: two } = build(
      `${header}\n${recibidosRow({ 28: "0,10", 29: "1000,00" })}\n${recibidosRow({ 28: "0,20", 29: "234,56" })}\n`,
    );
    const row1 = /<row  r="1">(.*?)<\/row>/.exec(two)![1]!;
    const totals = [
      ...row1.matchAll(
        /<c r="([A-Z]+)1" s="64"><f>SUM\(([A-Z]+)4:([A-Z]+)5\)<\/f><v>([^<]+)<\/v><\/c>/g,
      ),
    ];
    // Neto Grav. IVA 0% (N) to Imp. Total (AD): every amount column, not Tipo Cambio (L).
    expect(totals.map((match) => match[1])).toEqual([
      ..."NOPQRSTUVWXYZ".split(""),
      "AA",
      "AB",
      "AC",
      "AD",
    ]);
    for (const match of totals) expect([match[2], match[3]]).toEqual([match[1], match[1]]);
    expect(row1.match(/<c /g)).toHaveLength(17);
    expect(row1).toContain('<c r="N1" s="64"><f>SUM(N4:N5)</f><v>0</v></c>');
    expect(row1).toContain('<c r="AC1" s="64"><f>SUM(AC4:AC5)</f><v>0.3</v></c>');
    expect(row1).toContain('<c r="AD1" s="64"><f>SUM(AD4:AD5)</f><v>1234.56</v></c>');
  });

  it("adds credit notes and foreign-currency amounts as ARCA gives them", () => {
    const { sheet: mixed } = build(
      `${header}\n${recibidosRow({ 29: "1000,00" })}\n${recibidosRow({ 1: "8", 29: "100,00" })}\n${recibidosRow({ 11: "1455,50", 12: "DOL", 29: "10,00" })}\n`,
    );
    expect(mixed).toContain('<c r="AD1" s="64"><f>SUM(AD4:AD6)</f><v>1110</v></c>');
  });

  it("keeps credit notes positive and a 14-digit CAE exact", () => {
    const credit = build(
      `${header}\n${recibidosRow({ 1: "8", 5: "12345678901234", 29: "100,00" })}\n`,
      { descriptions: PAGE_DESCRIPTIONS },
    ).sheet;
    expect(credit).toContain("8 - Nota de Crédito B");
    expect(credit).toContain('<c r="F4" s="65"><v>12345678901234</v></c>');
    expect(credit).toContain('<c r="AD4" s="64"><v>100</v></c>');
  });

  it("uses the page's descriptions, and the code when the page has none", () => {
    const { sheet: withPage } = build(
      `${header}\n${recibidosRow({ 1: "6", 6: "86", 9: "99" })}\n${recibidosRow({ 1: "999", 6: "77", 9: "" })}\n`,
      {
        descriptions: {
          comprobante: { "6": "6 - Factura B (página)" },
          document: { "86": "CUIL (página)" },
        },
      },
    );
    expect(withPage).toContain(
      '<c t="inlineStr" r="B4"><is><t>6 - Factura B (página)</t></is></c>',
    );
    expect(withPage).toContain('<c t="inlineStr" r="G4"><is><t>CUIL (página)</t></is></c>');
    expect(withPage).toContain('<c r="J4" s="65"><v>99</v></c>');
    expect(withPage).toContain('<c r="B5" s="65"><v>999</v></c>');
    expect(withPage).toContain('<c r="G5" s="65"><v>77</v></c>');
  });

  it("keeps ARCA's codes as they are when the page gives no descriptions", () => {
    // 63, 81, 82 and 112 are real codes: nothing of ours describes them, or any other.
    const csv = ["6", "63", "81", "82", "112"]
      .map((code) => recibidosRow({ 1: code, 6: "80", 9: "96" }))
      .join("\n");
    const { sheet: bare } = build(`${header}\n${csv}\n`);
    expect(bare).not.toMatch(/<t>\d+ - /);
    expect(bare).not.toContain("<t>CUIT</t>");
    expect(bare).not.toContain("<t>DNI</t>");
    ["6", "63", "81", "82", "112"].forEach((code, index) => {
      const r = index + 4;
      expect(bare).toContain(`<c r="B${r}" s="65"><v>${code}</v></c>`);
      expect(bare).toContain(`<c r="G${r}" s="65"><v>80</v></c>`);
      expect(bare).toContain(`<c r="J${r}" s="65"><v>96</v></c>`);
    });
  });

  it("prefixes the code when the page gives only the description", () => {
    const { sheet: prefixed } = build(`${header}\n${recibidosRow()}\n`, {
      descriptions: { comprobante: { "6": "Factura B (página)" } },
    });
    expect(prefixed).toContain("<t>6 - Factura B (página)</t>");
  });

  it("counts the codes the page described and those left as bare codes", () => {
    const parsed = parseMisComprobantesCsv(
      `${header}\n${recibidosRow()}\n${recibidosRow({ 1: "8", 6: "86" })}\n`,
    );
    expect(
      countDescriptionSources(parsed, {
        comprobante: { "6": "Factura B" },
        document: {},
      }),
    ).toEqual({ page: 1, codeOnly: 3 });
  });

  it("sizes columns like DataTables: 1.3 x longest, 52 over 40, minimum 6", () => {
    const wide = "X".repeat(41);
    const csv = `${header};"Obs"\n${recibidosRow({ 8: wide })};\n`;
    const { sheet: sized } = build(csv);
    const cols = [
      ...sized.matchAll(/<col min="(\d+)" max="(\d+)" width="([^"]+)" customWidth="1"\/>/g),
    ];
    expect(cols).toHaveLength(31);
    const width = (index: number) => cols[index]![3];
    expect(width(0)).toBe(String(10 * 1.3)); // "02/01/2026"
    expect(width(3)).toBe("15.600000000000001"); // "Número Desde" (12)
    expect(width(24)).toBe("23.400000000000002"); // "Neto Gravado Total" (18)
    expect(width(8)).toBe("52"); // 41 characters
    expect(width(30)).toBe("6"); // "Obs" with no data
    expect(cols[5]![1]).toBe("6");
    expect(cols[5]![2]).toBe("6");
  });

  it("sizes amount columns on the formatted value, the total included", () => {
    const { sheet: big } = build(
      `${header}\n${recibidosRow({ 29: "1234567,89" })}\n${recibidosRow({ 29: "1234567,89" })}\n`,
    );
    const cols = [...big.matchAll(/<col min="\d+" max="\d+" width="([^"]+)" customWidth="1"\/>/g)];
    expect(cols[29]![1]).toBe("15.600000000000001"); // "2,469,135.78" (12)
  });

  it("titles emitidos files and keeps unknown columns under their CSV name", () => {
    const { sheet: emitidos } = build(
      '"Fecha de Emisión";"Tipo de Comprobante";"Punto de Venta";"Número Desde";"Imp. Total";"Observaciones"\n2026-11-06;11;5;123;1210,50;nota extra\n',
      { title: "Mis Comprobantes Emitidos - CUIT 20999999995" },
    );
    expect(emitidos).toContain("Mis Comprobantes Emitidos - CUIT 20999999995");
    expect(emitidos).toContain("<t>Observaciones</t>");
    expect(emitidos).toContain('<c t="inlineStr" r="F4"><is><t>nota extra</t></is></c>');
    expect(emitidos).toContain('<c r="E4" s="64"><v>1210.5</v></c>');
    expect(emitidos).toContain(
      '<row  r="1"><c r="E1" s="64"><f>SUM(E4:E4)</f><v>1210.5</v></c></row>',
    );
    expect(emitidos).not.toContain("mergeCell");
  });
});
