import { describe, expect, it } from "vitest";

import { CONSTANCIA_OPERATION, planCertificates } from "./certificates.ts";

const file = (path: string) => ({
  kind: "constancia",
  path,
  fileName: path.split("/").at(-1)!,
  mimeType: "application/pdf",
  sizeBytes: 10,
});

const job = { id: "job-1", clientId: "client-1", targetCuit: "20111111112" };
const artifacts = [
  { id: "art-1", ...file("r/j/inscripcion.pdf") },
  { id: "art-2", ...file("r/j/opcion.pdf") },
];

const result = {
  targetCuit: "20111111112",
  monotributista: true,
  documents: [
    {
      tipo: "inscripcion",
      validFrom: "2026-12-01",
      validUntil: "2027-03-01",
      verifier: "123456",
      issuedAt: "10:20:30",
      file: file("r/j/inscripcion.pdf"),
    },
    {
      tipo: "opcion-monotributo",
      validFrom: null,
      validUntil: null,
      verifier: null,
      issuedAt: null,
      file: file("r/j/opcion.pdf"),
    },
  ],
  warnings: ["aviso"],
};

describe("planCertificates", () => {
  it("throws when the result belongs to another CUIT than the job", () => {
    expect(() =>
      planCertificates({
        operationType: CONSTANCIA_OPERATION,
        result: { ...result, targetCuit: "27160336922" },
        job,
        artifacts,
      }),
    ).toThrow("Constancia result for another CUIT than the job");
  });

  it("throws when a constancia result has no documents", () => {
    expect(() =>
      planCertificates({
        operationType: CONSTANCIA_OPERATION,
        result: { ...result, documents: [] },
        job,
        artifacts,
      }),
    ).toThrow(/>=1/);
  });

  it("maps each document to a row linked to its artifact", () => {
    const rows = planCertificates({ operationType: CONSTANCIA_OPERATION, result, job, artifacts });
    expect(rows).toEqual([
      {
        jobId: "job-1",
        clientId: "client-1",
        targetCuit: "20111111112",
        kind: "INSCRIPCION",
        validFrom: new Date("2026-12-01T00:00:00.000Z"),
        validUntil: new Date("2027-03-01T00:00:00.000Z"),
        verifier: "123456",
        issuedAt: "10:20:30",
        artifactId: "art-1",
        monotributista: true,
      },
      {
        jobId: "job-1",
        clientId: "client-1",
        targetCuit: "20111111112",
        kind: "OPCION_MONOTRIBUTO",
        validFrom: null,
        validUntil: null,
        verifier: null,
        issuedAt: null,
        artifactId: "art-2",
        monotributista: true,
      },
    ]);
  });

  it("accepts a result without warnings", () => {
    const { warnings: _w, ...rest } = result;
    expect(
      planCertificates({ operationType: CONSTANCIA_OPERATION, result: rest, job, artifacts }),
    ).toHaveLength(2);
  });

  it.each([
    ["a non-object", null],
    ["a bad tipo", { ...result, documents: [{ ...result.documents[0], tipo: "otro" }] }],
    ["a bad date", { ...result, documents: [{ ...result.documents[0], validFrom: "01-12-2026" }] }],
    ["a missing flag", { ...result, monotributista: undefined }],
  ])("throws on %s", (_name, bad) => {
    expect(() =>
      planCertificates({ operationType: CONSTANCIA_OPERATION, result: bad, job, artifacts }),
    ).toThrow(/./);
  });

  it("throws when a document has no saved artifact", () => {
    expect(() =>
      planCertificates({
        operationType: CONSTANCIA_OPERATION,
        result,
        job,
        artifacts: artifacts.slice(0, 1),
      }),
    ).toThrow(/./);
  });

  it("writes nothing for other operations", () => {
    expect(
      planCertificates({ operationType: "mis-comprobantes", result: {}, job, artifacts }),
    ).toEqual([]);
  });
});
