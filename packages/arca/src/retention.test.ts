import { describe, expect, it } from "vitest";

import { getOperation, operations } from "./registry.ts";
import { deleteAfterFor, EXPIRY_FALLBACK_DAYS } from "./retention.ts";

const savedAt = new Date("2026-12-04T15:30:00.000Z");
const constancia = getOperation("constancia-inscripcion");
const misComprobantes = getOperation("mis-comprobantes");

describe("deleteAfterFor", () => {
  it("deletes a constancia PDF 90 days after its vencimiento, for both kinds", () => {
    for (const kind of ["constancia-inscripcion-pdf", "constancia-opcion-monotributo-pdf"]) {
      expect(deleteAfterFor(constancia, { kind, expiresOn: "2027-01-03" }, savedAt)).toEqual(
        new Date("2027-04-03T00:00:00.000Z"),
      );
    }
  });

  it("falls back to 120 days after creation when ARCA gave no vigencia", () => {
    expect(EXPIRY_FALLBACK_DAYS).toBe(120);
    const expected = new Date("2027-04-03T15:30:00.000Z");
    for (const expiresOn of [undefined, null]) {
      expect(
        deleteAfterFor(constancia, { kind: "constancia-inscripcion-pdf", expiresOn }, savedAt),
      ).toEqual(expected);
    }
  });

  it("deletes Mis Comprobantes xlsx and csv 183 days after creation, ignoring any vencimiento", () => {
    for (const kind of [
      "mis-comprobantes-emitidos-csv",
      "mis-comprobantes-emitidos-xlsx",
      "mis-comprobantes-recibidos-csv",
      "mis-comprobantes-recibidos-xlsx",
    ]) {
      expect(deleteAfterFor(misComprobantes, { kind }, savedAt)).toEqual(
        new Date("2027-06-05T15:30:00.000Z"),
      );
    }
  });

  it("fails for an artifact kind the operation did not declare", () => {
    expect(() => deleteAfterFor(constancia, { kind: "mystery-pdf" }, savedAt)).toThrow(
      'Operation "constancia-inscripcion" saved an artifact of kind "mystery-pdf" without declaring its retention',
    );
  });

  it("makes every operation declare a retention that is valid", () => {
    for (const operation of operations) {
      for (const retention of Object.values(operation.retention)) {
        expect(["expiry", "created"]).toContain(retention.from);
        expect(Number.isInteger(retention.days) && retention.days > 0).toBe(true);
      }
    }
  });
});
