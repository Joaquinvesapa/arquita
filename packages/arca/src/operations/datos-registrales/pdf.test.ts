import { zlibSync } from "fflate";
import { describe, expect, it } from "vitest";

import { fakeReportPdf } from "../constancia-inscripcion/fake-sistema-registral.ts";
import { pdfHoldsCuit } from "./pdf.ts";

const OWN = "20111111112";
const OTHER = "30222222224";
const NO_TEXT = Buffer.from("%PDF-1.4\n1 0 obj\n<< >>\nendobj\n%%EOF\n", "latin1");
const src = (cuit: string) =>
  `https://seti.afip.gob.ar/listasabana-web/home/APP/connector/0/7/source/resumen_${cuit}.pdf`;

function stream(text: string, flate: boolean): Buffer {
  const body = flate ? zlibSync(new TextEncoder().encode(text)) : Buffer.from(text, "latin1");
  const filter = flate ? " /Filter /FlateDecode" : "";
  return Buffer.concat([
    Buffer.from(`<< /Length ${body.byteLength}${filter} >>\nstream\n`, "latin1"),
    body,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
  ]);
}

/** A plain stream and a Flate stream with a plain object between them that is not page text. */
function pdfWithObjectBetweenStreams(streamCuit: string, objectText: string): Uint8Array {
  return Buffer.concat([
    Buffer.from("%PDF-1.4\n4 0 obj\n", "latin1"),
    stream(`BT (CUIT/CUIL ${streamCuit}) Tj ET`, false),
    Buffer.from(`6 0 obj\n<< /Producer (${objectText}) >>\nendobj\n7 0 obj\n`, "latin1"),
    stream("BT (Actividades) Tj ET", true),
    Buffer.from("%%EOF\n", "latin1"),
  ]);
}

describe("pdfHoldsCuit", () => {
  it("accepts the target's report: src names the target and the text holds it", () => {
    expect(pdfHoldsCuit(fakeReportPdf(OWN), OWN, src(OWN))).toBe(true);
  });

  it("accepts a report holding the target and another CUIT when src names the target", () => {
    expect(pdfHoldsCuit(fakeReportPdf([OWN, OTHER]), OWN, src(OWN))).toBe(true);
  });

  it("rejects another person's report that only mentions the target (src names the other)", () => {
    expect(pdfHoldsCuit(fakeReportPdf([OTHER, OWN]), OWN, src(OTHER))).toBe(false);
  });

  it("rejects when src names another CUIT even if the text holds the target", () => {
    expect(pdfHoldsCuit(fakeReportPdf(OWN), OWN, src(OTHER))).toBe(false);
  });

  it("rejects a PDF whose readable CUITs lack the target even when src names it", () => {
    expect(pdfHoldsCuit(fakeReportPdf(OTHER), OWN, src(OWN))).toBe(false);
  });

  it("does not match the target inside a longer number", () => {
    const longer = Buffer.from(fakeReportPdf(OTHER)); // readable CUIT, not the target
    expect(pdfHoldsCuit(longer, OWN, src(OWN))).toBe(false);
    const embedded = pdfWithObjectBetweenStreams(`9${OWN}9`, "x");
    expect(pdfHoldsCuit(embedded, OWN, src(OWN))).toBe(true); // no readable CUIT: src decides
    expect(pdfHoldsCuit(pdfWithObjectBetweenStreams(`9${OWN}9 ${OTHER}`, "x"), OWN, src(OWN))).toBe(
      false,
    );
  });

  it("reads only stream bodies, not objects between an endstream and the next stream", () => {
    expect(pdfHoldsCuit(pdfWithObjectBetweenStreams(OTHER, OWN), OWN, src(OWN))).toBe(false);
  });

  it("lets the src name decide when the PDF has no readable CUIT", () => {
    expect(pdfHoldsCuit(NO_TEXT, OWN, src(OWN))).toBe(true);
    expect(pdfHoldsCuit(NO_TEXT, OWN, src(OTHER))).toBe(false);
    expect(pdfHoldsCuit(NO_TEXT, OWN, "https://seti.afip.gob.ar/x/report.pdf")).toBe(false);
  });
});
