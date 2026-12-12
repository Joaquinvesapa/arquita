import { describe, expect, it } from "vitest";

import { ccmaTableHtml, type FakeCcmaGroup } from "./fake-ccma.ts";
import { parseCcmaAmount, parseCcmaRows, parseCcmaSummary } from "./parse.ts";

// Synthetic data only: amounts are illustrative.
const groups: FakeCcmaGroup[] = [
  {
    period: "12/2026",
    impuesto: "020",
    concepto: "019",
    movements: [
      { subconcepto: "019", description: "Obligacion Mensual Monot.", debe: "1,000.00" },
      { subconcepto: "019", description: "Pago Obligacion Mensual Monot.", haber: "400.00" },
      { subconcepto: "019", description: "Pago Obligacion Mensual Monot.", haber: "100.50" },
      { subconcepto: "051", description: "Intereses Resarcitorios Monot.", debe: "12.34" },
      {
        subconcepto: "019",
        description: "Crédito Reimput 1",
        haber: "0.50",
        icon: false,
      },
    ],
    saldo: "(511.34)",
  },
  {
    period: "12/2026",
    impuesto: "021",
    concepto: "019",
    movements: [
      { subconcepto: "052", description: "Intereses Capitaliz. Monot. Aut.", debe: "5.00" },
      { subconcepto: "078", description: "Pago Ajustes Monot. / Auton.", haber: "5.00" },
    ],
    saldo: "0.00",
  },
  {
    period: "11/2005",
    impuesto: "AUT",
    concepto: "019",
    movements: [
      { subconcepto: "019", description: "Obligacion Mensual Autonomo", debe: "2,345.67" },
      { subconcepto: "019", description: "Pago", haber: "3,000.00" },
    ],
    // ARCA's saldo is kept as is even when it does not match haber - debe.
    saldo: "650.00",
  },
];

describe("parseCcmaAmount", () => {
  it("reads US numbers and parentheses as negatives", () => {
    expect(parseCcmaAmount("1,234.56")).toBe(1234.56);
    expect(parseCcmaAmount("(1,234.56)")).toBe(-1234.56);
    expect(parseCcmaAmount("-0.10")).toBe(-0.1);
    expect(parseCcmaAmount(" ")).toBeNull();
    expect(() => parseCcmaAmount("1.234,56")).toThrow(/formato/);
  });
});

describe("parseCcmaRows", () => {
  it("groups movements by período and impuesto in ARCA's order with summed sides", () => {
    expect(parseCcmaRows(ccmaTableHtml(groups))).toEqual([
      {
        period: "12/2026",
        impuesto: "020",
        concepto: "019",
        subconceptos: {
          "019": { debe: 1000, haber: 501 },
          "051": { debe: 12.34, haber: null },
        },
        saldo: -511.34,
      },
      {
        period: "12/2026",
        impuesto: "021",
        concepto: "019",
        subconceptos: {
          "052": { debe: 5, haber: null },
          "078": { debe: null, haber: 5 },
        },
        saldo: 0,
      },
      {
        period: "11/2005",
        impuesto: "AUT",
        concepto: "019",
        subconceptos: { "019": { debe: 2345.67, haber: 3000 } },
        saldo: 650,
      },
    ]);
  });

  it("returns no rows for an empty table (header only)", () => {
    expect(parseCcmaRows(ccmaTableHtml([]))).toEqual([]);
    expect(parseCcmaRows("")).toEqual([]);
  });

  it("fails when a group has movements but no closing Saldo row", () => {
    const full = ccmaTableHtml(groups.slice(0, 1));
    // Drop the last row: the group's «Saldo».
    const cut = full.lastIndexOf("<tr>");
    const html = full.slice(0, cut) + full.slice(full.indexOf("</tr>", cut) + 5);
    expect(() => parseCcmaRows(html)).toThrow(/Saldo/);
  });
});

describe("parseCcmaSummary", () => {
  it("reads the fecha de cálculo and the totals", () => {
    const text =
      "FECHA DE CÁLCULO: 12/12/2026\nPERÍODO TOTAL CALCULADO 01/2026 - 12/2026\nTotal Saldo Deudor: 1,000.00\nTotal Saldo Acreedor: 0.00";
    expect(parseCcmaSummary(text)).toEqual({
      calculationDate: "2026-12-12",
      totalDeudor: 1000,
      totalAcreedor: 0,
    });
    expect(parseCcmaSummary("nada")).toEqual({
      calculationDate: null,
      totalDeudor: null,
      totalAcreedor: null,
    });
  });
});
