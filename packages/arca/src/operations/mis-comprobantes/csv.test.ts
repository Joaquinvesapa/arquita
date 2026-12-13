import { describe, expect, it } from "vitest";

import { ArcaError } from "../../errors.ts";
import { csvHeaderNames, parseMisComprobantesCsv, PARSER_VERSION, V1_HEADERS } from "./csv.ts";

const header = V1_HEADERS.map((name) => `"${name}"`).join(";");
const row =
  "2026-11-06;18;81;63609748;63609748;37430006563501;80;30657866330;LITORAL GAS S A;;;1,00;$;0,00;0,00;0,00;0,00;0,00;0,00;0,00;2520,26;12000,86;0,00;0,00;12000,86;0,00;0,00;0,00;2520,26;14406,12";

const csvHeaderNamesOriginal = (line: string) => line.split(";").map((n) => n.replaceAll('"', ""));

describe("parseMisComprobantesCsv", () => {
  it("has the 30 observed columns", () => {
    expect(V1_HEADERS).toHaveLength(30);
  });

  it("parses the observed layout with typed cells", () => {
    const parsed = parseMisComprobantesCsv(`${header}\r\n${row}\r\n`);
    expect(parsed.parserVersion).toBe(PARSER_VERSION);
    expect(parsed.rows).toHaveLength(1);
    const [cells] = parsed.rows;
    const at = (name: string) => cells?.[V1_HEADERS.indexOf(name as never)];
    expect(at("Fecha de Emisión")).toBe("2026-11-06");
    expect(at("Tipo de Comprobante")).toBe(18);
    expect(at("Número Desde")).toBe(63609748);
    expect(at("Cód. Autorización")).toBe("37430006563501");
    expect(at("Nro. Doc. Emisor")).toBe("30657866330");
    expect(at("Denominación Emisor")).toBe("LITORAL GAS S A");
    expect(at("Nro. Doc. Receptor")).toBeNull();
    expect(at("Tipo Cambio")).toBe(1);
    expect(at("Moneda")).toBe("$");
    expect(at("IVA 21%")).toBe(2520.26);
    expect(at("Imp. Total")).toBe(14406.12);
  });

  it("accepts a BOM, a missing final newline and quoted cells with separators", () => {
    const quoted = row.replace("LITORAL GAS S A", '"GAS; S ""A"""');
    const parsed = parseMisComprobantesCsv(`﻿${header}\n${quoted}`);
    expect(parsed.rows[0]?.[V1_HEADERS.indexOf("Denominación Emisor")]).toBe('GAS; S "A"');
  });

  it("returns no rows for a header-only file", () => {
    expect(parseMisComprobantesCsv(`${header}\n`).rows).toEqual([]);
  });

  it("detects the recibidos layout and bumps the parser version", () => {
    const parsed = parseMisComprobantesCsv(`${header}\n${row}\n`);
    expect(PARSER_VERSION).toBe("v2");
    expect(parsed.layout).toBe("recibidos");
  });

  describe("emitidos layout (receptor columns, no emisor columns)", () => {
    const emitidosHeader =
      '"Fecha de Emisión";"Tipo de Comprobante";"Punto de Venta";"Número Desde";"Número Hasta";"Cód. Autorización";"Tipo Doc. Receptor";"Nro. Doc. Receptor";"Denominación Receptor";"Tipo Cambio";"Moneda";"Imp. Neto Gravado Total";"Total IVA";"Imp. Total"';
    const emitidosRow =
      "2026-11-06;11;5;123;123;70123456789012;80;30657866330;CLIENTE SRL;1,00;$;1000,00;210,00;1210,00";

    it("parses a realistic row with numeric amounts and a text receptor CUIT", () => {
      const parsed = parseMisComprobantesCsv(`${emitidosHeader}\r\n${emitidosRow}\r\n`);
      expect(parsed.layout).toBe("emitidos");
      expect(parsed.columns.map((c) => c.name)).toEqual(csvHeaderNamesOriginal(emitidosHeader));
      const at = (name: string) =>
        parsed.rows[0]?.[parsed.columns.findIndex((c) => c.name === name)];
      expect(at("Fecha de Emisión")).toBe("2026-11-06");
      expect(at("Tipo de Comprobante")).toBe(11);
      expect(at("Tipo Doc. Receptor")).toBe(80);
      expect(at("Nro. Doc. Receptor")).toBe("30657866330");
      expect(at("Denominación Receptor")).toBe("CLIENTE SRL");
      expect(at("Cód. Autorización")).toBe("70123456789012");
      expect(at("Imp. Neto Gravado Total")).toBe(1000);
      expect(at("Total IVA")).toBe(210);
      expect(at("Imp. Total")).toBe(1210);
    });

    it("parses extra unknown columns in a different order, keeping their order", () => {
      const text =
        '"Observaciones";"Imp. Total";"Número Desde";"Fecha de Emisión";"Punto de Venta";"Tipo de Comprobante"\n"hola; chau";12,5;7;06/11/2026;3;1\n';
      const parsed = parseMisComprobantesCsv(text);
      expect(parsed.layout).toBe("other");
      expect(parsed.columns.map((c) => c.name)).toEqual([
        "Observaciones",
        "Imp. Total",
        "Número Desde",
        "Fecha de Emisión",
        "Punto de Venta",
        "Tipo de Comprobante",
      ]);
      expect(parsed.rows[0]).toEqual(["hola; chau", 12.5, 7, "2026-11-06", 3, 1]);
    });

    it("matches headers ignoring case, accents, quotes and spaces", () => {
      const text =
        "fecha de emision; TIPO DE COMPROBANTE ;punto de venta;numero desde;imp. total\n2026-11-06;1;1;1;1,00\n";
      expect(parseMisComprobantesCsv(text).rows).toEqual([["2026-11-06", 1, 1, 1, 1]]);
    });

    it("fails with EXPORT_FORMAT_CHANGED when a core column is missing", () => {
      const text =
        emitidosHeader.replace(';"Imp. Total"', "") +
        "\n" +
        emitidosRow.replace(/;1210,00$/, "") +
        "\n";
      expect(() => parseMisComprobantesCsv(text)).toThrow(
        expect.objectContaining({ code: "EXPORT_FORMAT_CHANGED", retryable: false }),
      );
    });
  });

  it("exposes the normalized header names only", () => {
    expect(csvHeaderNames('\ufeff"Fecha de Emisión";" Imp. Total "\n2026-11-06;99,00\n')).toEqual([
      "fecha de emision",
      "imp. total",
    ]);
    expect(csvHeaderNames("")).toEqual([]);
  });

  it("fails with a non-retryable EXPORT_FORMAT_CHANGED on an unknown header", () => {
    const text = `"Fecha";"Total"\n2026-11-06;1,00\n`;
    expect(() => parseMisComprobantesCsv(text)).toThrow(ArcaError);
    expect(() => parseMisComprobantesCsv(text)).toThrow(
      expect.objectContaining({
        code: "EXPORT_FORMAT_CHANGED",
        message: "ARCA cambió el formato del CSV",
        retryable: false,
      }),
    );
  });

  it("fails on a malformed cell without echoing its content", () => {
    const bad = row.replace("14406,12", "abc");
    const attempt = () => parseMisComprobantesCsv(`${header}\n${bad}\n`);
    expect(attempt).toThrow(expect.objectContaining({ code: "EXPORT_FORMAT_CHANGED" }));
    expect(attempt).not.toThrow(/abc/);
  });

  it("fails when a row has the wrong number of cells", () => {
    expect(() => parseMisComprobantesCsv(`${header}\n2026-11-06;18\n`)).toThrow(
      "ARCA cambió el formato del CSV",
    );
  });
});
