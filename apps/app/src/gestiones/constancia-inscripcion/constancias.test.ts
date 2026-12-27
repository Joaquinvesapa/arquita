import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildConstanciaPeople, constanciaState, type CertificateRow } from "./constancias.ts";

const OWN = "20284561237";
const REP = "30715849302";
const NO_SVC = "27111111114";
const TODAY = "2026-12-04";

const client = (over: Partial<Parameters<typeof buildConstanciaPeople>[0]> = {}) => ({
  name: "Marcelo Rinaldi",
  cuit: OWN,
  ivaCondition: null,
  hasRelations: true,
  representees: [
    { cuit: REP, name: "Sucesión de Hugo", services: ["Sistema Registral"] },
    { cuit: NO_SVC, name: null, services: ["Mis Comprobantes"] },
  ],
  ...over,
});

let seq = 0;
const cert = (over: Partial<CertificateRow> = {}): CertificateRow => ({
  id: `c${++seq}`,
  jobId: "job1",
  targetCuit: OWN,
  kind: "INSCRIPCION",
  validUntil: "2027-01-03",
  verifier: "840216395027",
  monotributista: false,
  createdAt: new Date("2026-12-01T15:00:00Z"),
  artifactId: `a${seq}`,
  fileName: `constancia_${seq}.pdf`,
  ...over,
});

const own = (certs: CertificateRow[], over = {}) =>
  buildConstanciaPeople(client(over), certs, TODAY)[0]!;

describe("constanciaState", () => {
  it("is Vigente with 8 days left, Vence pronto with exactly 7", () => {
    expect(constanciaState("2026-12-12", TODAY)).toEqual({ state: "vigente", daysLeft: 8 });
    expect(constanciaState("2026-12-11", TODAY)).toEqual({ state: "vence-pronto", daysLeft: 7 });
  });
  it("is Vence pronto on the last day and Vencida the day after", () => {
    expect(constanciaState("2026-12-04", TODAY)).toEqual({ state: "vence-pronto", daysLeft: 0 });
    expect(constanciaState("2026-12-03", TODAY)).toEqual({ state: "vencida", daysLeft: -1 });
  });
  it("has no state to compute without a vigencia", () => {
    expect(constanciaState(null, TODAY)).toEqual({ state: "sin-vigencia", daysLeft: null });
  });
});

describe("buildConstanciaPeople", () => {
  it("keeps the vigencia and verificador when the PDF was deleted, and still lets them ask a new one", () => {
    const person = own([cert({ validUntil: "2026-09-01", artifactId: null, fileName: null })]);
    expect(person).toMatchObject({
      state: "vencida",
      filesDeleted: true,
      needsRequest: true,
      docs: [
        {
          kind: "INSCRIPCION",
          artifactId: null,
          validUntil: "2026-09-01",
          verifier: "840216395027",
        },
      ],
    });
  });

  it("is not filesDeleted while the PDF exists", () => {
    expect(own([cert()]).filesDeleted).toBe(false);
    expect(own([]).filesDeleted).toBe(false);
  });

  it("lists the own person first, then represented ones; Nunca descargada without certificates", () => {
    const people = buildConstanciaPeople(client(), [], TODAY);
    expect(people.map((p) => [p.cuit, p.own, p.state])).toEqual([
      [OWN, true, "nunca"],
      [REP, false, "nunca"],
      [NO_SVC, false, "sin-servicio"],
    ]);
    expect(people[1]!.name).toBe("Sucesión de Hugo");
    expect(people[2]!.name).toBeNull();
  });

  it("offers only the own person when the client has no relations", () => {
    const people = buildConstanciaPeople(client({ hasRelations: false }), [], TODAY);
    expect(people.map((p) => p.cuit)).toEqual([OWN]);
  });

  it("marks persons without Sistema registral as Sin servicio even with an old certificate", () => {
    const people = buildConstanciaPeople(client(), [cert({ targetCuit: NO_SVC })], TODAY);
    expect(people[2]!.state).toBe("sin-servicio");
  });

  it("uses the latest certificate per person and kind", () => {
    const older = cert({ validUntil: "2026-11-01", createdAt: new Date("2026-10-01T12:00:00Z") });
    const newer = cert({ validUntil: "2027-01-03", createdAt: new Date("2026-12-01T12:00:00Z") });
    const person = own([older, newer]);
    expect(person.state).toBe("vigente");
    expect(person.docs).toHaveLength(1);
    expect(person.docs[0]).toMatchObject({
      kind: "INSCRIPCION",
      artifactId: newer.artifactId,
      fileName: newer.fileName,
      validUntil: "2027-01-03",
      verifier: "840216395027",
    });
    expect(person.downloadedAt).toBe(newer.createdAt.toISOString());
  });

  it("keeps certificates of each person apart", () => {
    const people = buildConstanciaPeople(
      client(),
      [cert({ validUntil: "2026-12-01" }), cert({ targetCuit: REP, validUntil: "2027-06-01" })],
      TODAY,
    );
    expect(people[0]!.state).toBe("vencida");
    expect(people[1]!.state).toBe("vigente");
  });

  it("shows the Opción PDF of the same run and the Monotributista pill", () => {
    const person = own([
      cert({ monotributista: true }),
      cert({ kind: "OPCION_MONOTRIBUTO", monotributista: true, verifier: "840216395118" }),
    ]);
    expect(person.docs.map((d) => d.kind)).toEqual(["INSCRIPCION", "OPCION_MONOTRIBUTO"]);
    expect(person.monotributista).toBe(true);
  });

  it("does not show an Opción PDF left from an older run", () => {
    const person = own([
      cert({
        jobId: "old",
        kind: "OPCION_MONOTRIBUTO",
        monotributista: true,
        createdAt: new Date("2026-06-01T12:00:00Z"),
      }),
      cert({ jobId: "new" }),
    ]);
    expect(person.docs.map((d) => d.kind)).toEqual(["INSCRIPCION"]);
    expect(person.monotributista).toBe(false);
  });

  it("uses the Opción when the latest run printed no Inscripción (ARCA showed only the Opción)", () => {
    const opcion = cert({
      jobId: "new",
      kind: "OPCION_MONOTRIBUTO",
      monotributista: true,
      validUntil: "2027-01-03",
      verifier: "840216395118",
    });
    const person = own(
      [
        cert({
          jobId: "old",
          validUntil: "2026-11-01",
          createdAt: new Date("2026-10-01T12:00:00Z"),
        }),
        opcion,
      ],
      { ivaCondition: "RESPONSABLE_INSCRIPTO" },
    );
    expect(person.state).toBe("vigente");
    expect(person.daysLeft).toBe(30);
    expect(person.docs).toEqual([
      expect.objectContaining({
        kind: "OPCION_MONOTRIBUTO",
        artifactId: opcion.artifactId,
        validUntil: "2027-01-03",
        verifier: "840216395118",
      }),
    ]);
    expect(person.downloadedAt).toBe(opcion.createdAt.toISOString());
    expect(person.monotributista).toBe(true);
    expect(person.notice).toBe("not-marked");
  });

  it("keeps the Inscripción of the latest run and hides an older Opción-only run", () => {
    const person = own(
      [
        cert({
          jobId: "old",
          kind: "OPCION_MONOTRIBUTO",
          monotributista: true,
          validUntil: "2027-03-01",
          createdAt: new Date("2026-11-01T00:00:00Z"),
        }),
        cert({ jobId: "new", validUntil: "2026-12-10" }),
      ],
      { ivaCondition: "MONOTRIBUTISTA" },
    );
    expect(person).toMatchObject({
      state: "vence-pronto",
      daysLeft: 6,
      notice: "marked-not-in-arca",
    });
    expect(person.docs.map((d) => d.kind)).toEqual(["INSCRIPCION"]);
  });

  it("uses a represented person's Opción-only run, without notice", () => {
    const rep = buildConstanciaPeople(
      client(),
      [
        cert({
          jobId: "r",
          targetCuit: REP,
          kind: "OPCION_MONOTRIBUTO",
          monotributista: true,
          validUntil: "2026-12-11",
        }),
      ],
      TODAY,
    ).find((p) => p.cuit === REP)!;
    expect(rep).toMatchObject({
      state: "vence-pronto",
      daysLeft: 7,
      monotributista: true,
      notice: null,
    });
  });

  it("warns when marked as monotributista but ARCA does not show it", () => {
    const person = own([cert({ monotributista: false })], { ivaCondition: "MONOTRIBUTISTA" });
    expect(person.notice).toBe("marked-not-in-arca");
    expect(person.monotributista).toBe(true);
  });

  it("warns when not marked but ARCA shows monotributista", () => {
    const person = own([cert({ monotributista: true })], { ivaCondition: "RESPONSABLE_INSCRIPTO" });
    expect(person.notice).toBe("not-marked");
    expect(person.monotributista).toBe(true);
  });

  it("has no notice when marking and ARCA agree, nor without a certificate", () => {
    expect(
      own([cert({ monotributista: true })], { ivaCondition: "MONOTRIBUTISTA" }).notice,
    ).toBeNull();
    expect(own([cert({ monotributista: false })], { ivaCondition: null }).notice).toBeNull();
    expect(own([], { ivaCondition: "MONOTRIBUTISTA" }).notice).toBeNull();
  });

  it("never warns about represented persons", () => {
    const people = buildConstanciaPeople(
      client({ ivaCondition: "MONOTRIBUTISTA" }),
      [cert({ targetCuit: REP, monotributista: true })],
      TODAY,
    );
    expect(people[1]!.notice).toBeNull();
    expect(people[1]!.monotributista).toBe(true);
  });

  it("counts as needing a new constancia: never, expiring, expired, unknown vigencia", () => {
    const people = buildConstanciaPeople(
      client({
        representees: [
          { cuit: REP, name: "A", services: ["Sistema registral"] },
          { cuit: NO_SVC, name: "B", services: ["Sistema registral"] },
        ],
      }),
      [cert({ validUntil: "2027-01-03" }), cert({ targetCuit: REP, validUntil: "2026-12-10" })],
      TODAY,
    );
    expect(people.map((p) => [p.state, p.needsRequest])).toEqual([
      ["vigente", false],
      ["vence-pronto", true],
      ["nunca", true],
    ]);
  });
});
