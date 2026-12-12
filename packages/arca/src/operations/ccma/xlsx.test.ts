import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { CcmaGroup } from "./parse.ts";
import { buildCcmaXlsx, CCMA_SHEET_NAME } from "./xlsx.ts";

// Synthetic data only.
const rows: CcmaGroup[] = [
  {
    period: "12/2026",
    impuesto: "020",
    concepto: "019",
    subconceptos: { "019": { debe: 1000, haber: 400.1 }, "051": { debe: 12.34, haber: null } },
    saldo: -612.24,
  },
  {
    period: "12/2026",
    impuesto: "021",
    concepto: "019",
    subconceptos: { "078": { debe: null, haber: 5 }, "052": { debe: 5, haber: null } },
    saldo: 0,
  },
  {
    period: "11/2026",
    impuesto: "020",
    concepto: "019",
    subconceptos: { "019": { debe: 1234567.89, haber: 0.2 } },
    saldo: 1.5,
  },
];

const input = {
  cuit: "20111111112",
  periodFrom: "2026-01",
  periodTo: "2026-12",
  calculationDate: "2026-12-12",
  rows,
};

function open(data: Uint8Array) {
  const files = unzipSync(data);
  const text = (name: string) => {
    const file = files[name];
    if (!file) throw new Error(`missing ${name}`);
    return strFromU8(file);
  };
  const sheet = text("xl/worksheets/sheet1.xml");
  const styles = text("xl/styles.xml");
  const list = (tag: string, parent: string) => {
    const block = new RegExp(`<${parent}[^>]*>([\\s\\S]*?)</${parent}>`).exec(styles)?.[1] ?? "";
    return block.match(new RegExp(`<${tag}\\b[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`, "g")) ?? [];
  };
  const fonts = list("font", "fonts");
  const fills = list("fill", "fills");
  const borders = list("border", "borders");
  const xfs = list("xf", "cellXfs");
  const cell = (ref: string) => {
    const match = new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(sheet);
    if (!match) return undefined;
    const xml = match[0];
    const xf = xfs[Number(/ s="(\d+)"/.exec(xml)?.[1] ?? 0)] ?? "";
    const attr = (name: string) => Number(new RegExp(` ${name}="(\\d+)"`).exec(xf)?.[1] ?? 0);
    return {
      xml,
      formula: /<f>([^<]*)<\/f>/.exec(xml)?.[1],
      value: /<v>([^<]*)<\/v>/.exec(xml)?.[1],
      text: /<t[^>]*>([^<]*)<\/t>/.exec(xml)?.[1],
      numFmt: attr("numFmtId"),
      font: fonts[attr("fontId")] ?? "",
      fill: fills[attr("fillId")] ?? "",
      border: borders[attr("borderId")] ?? "",
      xf,
    };
  };
  return { files, text, sheet, styles, cell };
}

describe("buildCcmaXlsx", () => {
  const book = open(buildCcmaXlsx(input));

  it("names the single sheet «Por período» and prints row 3 on every page", () => {
    expect(CCMA_SHEET_NAME).toBe("Por período");
    const workbook = book.text("xl/workbook.xml");
    expect(workbook.match(/<sheet /g)).toHaveLength(1);
    expect(workbook).toContain('name="Por período"');
    expect(workbook).toContain(
      `<definedName name="_xlnm.Print_Titles" localSheetId="0">'Por período'!$3:$3</definedName>`,
    );
    expect(book.sheet).toContain(
      '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>',
    );
    expect(book.sheet).toContain('<pageSetUpPr fitToPage="1"/>');
  });

  it("writes two-line headers per subconcepto sorted by code, then Saldo", () => {
    const headers = "ABCDEFGHIJKL".split("").map((col) => book.cell(`${col}3`)?.text);
    expect(headers).toEqual([
      "Período",
      "Impuesto",
      "Concepto",
      "Capital 019\nDebe",
      "Capital 019\nHaber",
      "Intereses 051\nDebe",
      "Intereses 051\nHaber",
      "Subcpto 052\nDebe",
      "Subcpto 052\nHaber",
      "Subcpto 078\nDebe",
      "Subcpto 078\nHaber",
      "Saldo",
    ]);
    expect(book.cell("M3")).toBeUndefined();
    const header = book.cell("D3")!;
    expect(header.fill).toContain('rgb="FF5652D9"');
    expect(header.font).toContain('rgb="FFFDFBFF"');
    expect(header.font).toContain("<b/>");
    expect(header.xf).toContain('wrapText="1"');
  });

  it("puts totals with SUBTOTAL and exact cached values on row 1", () => {
    expect(book.cell("A1")?.text).toBe("Totales");
    expect(book.cell("A1")?.fill).toContain('rgb="FFF0EAFB"');
    const totals = Object.fromEntries(
      "DEFGHIJKL".split("").map((col) => {
        const c = book.cell(`${col}1`)!;
        return [col, [c.formula, c.value, c.numFmt]];
      }),
    );
    expect(totals).toEqual({
      D: ["SUBTOTAL(9,D4:D6)", "1235567.89", 4],
      E: ["SUBTOTAL(9,E4:E6)", "400.3", 4],
      F: ["SUBTOTAL(9,F4:F6)", "12.34", 4],
      G: ["SUBTOTAL(9,G4:G6)", "0", 4],
      H: ["SUBTOTAL(9,H4:H6)", "5", 4],
      I: ["SUBTOTAL(9,I4:I6)", "0", 4],
      J: ["SUBTOTAL(9,J4:J6)", "0", 4],
      K: ["SUBTOTAL(9,K4:K6)", "5", 4],
      L: ["SUBTOTAL(9,L4:L6)", "-610.74", 4],
    });
    expect(book.cell("L1")?.font).toContain('rgb="FFB3261E"');
  });

  it("merges the title across the table on row 2", () => {
    const title = book.cell("A2")!;
    expect(title.text).toBe(
      "CCMA · Cuenta corriente de monotributistas y autónomos — CUIT 20-11111111-2 · Períodos 01/2026 a 12/2026 · Fecha de cálculo 12/12/2026",
    );
    expect(title.font).toContain('<name val="Source Serif 4"/>');
    expect(title.font).toContain('<sz val="13"/>');
    expect(title.font).toContain("<b/>");
    expect(book.sheet).toContain('<mergeCell ref="A2:L2"/>');
  });

  it("adds the autofilter on row 3 and freezes panes at D4 with gridlines hidden", () => {
    expect(book.sheet).toContain('<autoFilter ref="A3:L6"/>');
    expect(book.sheet).toContain('showGridLines="0"');
    expect(book.sheet).toContain(
      '<pane xSplit="3" ySplit="3" topLeftCell="D4" activePane="bottomRight" state="frozen"/>',
    );
  });

  it("writes one row per group with amounts, empty cells for absent ones and ARCA's saldo", () => {
    expect(["A4", "B4", "C4"].map((ref) => book.cell(ref)?.text)).toEqual([
      "12/2026",
      "020",
      "019",
    ]);
    expect(book.cell("D4")?.value).toBe("1000");
    expect(book.cell("E4")?.value).toBe("400.1");
    expect(book.cell("F4")?.value).toBe("12.34");
    // Absent amounts are styled empty cells, never 0.
    for (const ref of ["G4", "H4", "I4", "J4", "K4", "D5", "E5", "J5"]) {
      expect(book.cell(ref)?.value).toBeUndefined();
    }
    expect(book.cell("H5")?.value).toBe("5");
    expect(book.cell("K5")?.value).toBe("5");
    expect(book.cell("L4")?.value).toBe("-612.24");
    expect(book.cell("L5")?.value).toBe("0");
    expect(book.cell("L6")?.value).toBe("1.5");
    const amount = book.cell("D4")!;
    expect(amount.numFmt).toBe(4);
    expect(amount.font).toContain('<name val="IBM Plex Mono"/>');
    expect(amount.font).toContain('<sz val="10"/>');
    expect(book.cell("A4")?.font).toContain('<name val="Inter"/>');
  });

  it("colors the saldo by sign in bold", () => {
    expect(book.cell("L4")?.font).toMatch(/<b\/>[\s\S]*rgb="FFB3261E"/);
    expect(book.cell("L6")?.font).toMatch(/<b\/>[\s\S]*rgb="FF357A54"/);
    expect(book.cell("L5")?.font).toContain("<b/>");
    expect(book.cell("L5")?.font).not.toMatch(/B3261E|357A54/);
  });

  it("centers Período, Impuesto and Concepto and keeps amounts right-aligned", () => {
    for (const ref of ["A4", "B4", "C4"]) {
      expect(book.cell(ref)?.xf).toContain('<alignment horizontal="center" vertical="center"/>');
    }
    expect(book.cell("D4")?.xf).not.toContain('horizontal="center"');
  });

  it("bands rows per período with thin grid borders", () => {
    expect(book.cell("A4")?.fill).toContain('rgb="FFF8F5FF"');
    expect(book.cell("G4")?.fill).toContain('rgb="FFF8F5FF"');
    expect(book.cell("A5")?.fill).toContain('rgb="FFF8F5FF"');
    expect(book.cell("A6")?.fill).toContain('rgb="FFFDFBFF"');
    expect(book.cell("A4")?.border).toContain('<left style="thin"><color rgb="FFE2D9F2"/></left>');
  });

  it("sizes columns from the widest formatted value or header line", () => {
    const widths = Object.fromEntries(
      [...book.sheet.matchAll(/<col min="(\d+)" max="\d+" width="([\d.]+)"/g)].map((m) => [
        Number(m[1]),
        Number(m[2]),
      ]),
    );
    // "1,235,567.89" (12 mono chars x 1.2) is wider than "Capital 019".
    expect(widths[4]).toBeCloseTo(12 * 1.2 + 3);
    // "Intereses 051" (13) is wider than "12.34" x 1.2.
    expect(widths[6]).toBeCloseTo(13 + 3);
    // 12/2026, Período and Totales are 7 characters.
    expect(widths[1]).toBeCloseTo(7 + 3);
  });
});

describe("buildCcmaXlsx with an empty period", () => {
  it("still produces a valid sheet with headers, zero totals and no data rows", () => {
    const book = open(buildCcmaXlsx({ ...input, rows: [] }));
    expect(["A3", "B3", "C3", "D3"].map((ref) => book.cell(ref)?.text)).toEqual([
      "Período",
      "Impuesto",
      "Concepto",
      "Saldo",
    ]);
    expect(book.cell("D1")?.formula).toBe("SUBTOTAL(9,D4:D4)");
    expect(book.cell("D1")?.value).toBe("0");
    expect(book.sheet).toContain('<autoFilter ref="A3:D3"/>');
    expect(book.sheet).toContain('<mergeCell ref="A2:D2"/>');
    expect(book.sheet).not.toContain('r="4"');
  });
});
