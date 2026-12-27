import { randomUUID } from "node:crypto";

import { prisma } from "@arquita/db";
import { describe, expect, it, vi } from "vitest";

import * as gestiones from "@/lib/gestiones";
import { dbEnabled, gestionesDb, OTHER, OWN, period, REP_NO, REP_OK } from "@/test/gestiones-db";

import { loadLauncherFacts } from "./launcher-facts.ts";
import { loadConstancias } from "./server.ts";

vi.mock("server-only", () => ({}));

describe.skipIf(!dbEnabled)("constancia de inscripción (database)", () => {
  const { counts, newClient, ok, registralClient, userA, userB } = gestionesDb();

  /** The detail with the constancias of each job. */
  async function detailOf(userId: string, runId: string) {
    const run = await gestiones.getGestion(userId, runId);
    if (!run) return null;
    const constancias = await loadConstancias(run.jobs);
    const jobs = run.jobs.map((job) => ({ ...job, ...constancias.get(job.id)! }));
    const documents = jobs.flatMap((job) => job.documents);
    return { ...run, jobs, files: documents.filter((doc) => doc.artifactId !== null).length };
  }

  const TODAY = "2026-12-04";
  const constancia = (targets: { clientId: string; cuits: string[] }[], over = {}) => ({
    operation: "constancia-inscripcion",
    targets,
    ...over,
  });

  async function certificate(
    jobId: string,
    clientId: string,
    targetCuit: string,
    over: {
      kind?: "INSCRIPCION" | "OPCION_MONOTRIBUTO";
      validUntil?: string | null;
      verifier?: string | null;
      monotributista?: boolean;
      createdAt?: Date;
    } = {},
  ) {
    const kind = over.kind ?? "INSCRIPCION";
    const artifact = await prisma.artifact.create({
      data: {
        jobId,
        kind: `constancia-${kind.toLowerCase()}-pdf`,
        path: `${jobId}/${randomUUID()}.pdf`,
        fileName: `constancia-${kind.toLowerCase()}_${targetCuit}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 1,
      },
    });
    await prisma.registrationCertificate.create({
      data: {
        jobId,
        clientId,
        targetCuit,
        kind,
        validUntil:
          over.validUntil === null
            ? null
            : new Date(`${over.validUntil ?? "2027-01-03"}T00:00:00Z`),
        validFrom: new Date("2026-12-04T00:00:00Z"),
        verifier: over.verifier === undefined ? "483920157264" : over.verifier,
        issuedAt: "10:12:30",
        artifactId: artifact.id,
        monotributista: over.monotributista ?? false,
        ...(over.createdAt ? { createdAt: over.createdAt } : {}),
      },
    });
    return artifact.id;
  }

  /** The persons as the constancia launcher shows them. */
  async function launcherClients() {
    const list = await gestiones.listGestionClients(userA);
    const facts = await loadLauncherFacts(list, TODAY);
    return list.map((client) => ({
      ...client,
      persons: client.persons.map((person) => {
        const own = facts[client.id]![person.cuit]!;
        return {
          ...person,
          ...own,
          registral: person.gestiones.includes("constancia-inscripcion"),
          monotributista: own.monotributistaWhy !== null,
        };
      }),
    }));
  }

  async function anyJob(clientId: string, cuit: string) {
    const launch = await gestiones.launchGestion(
      userA,
      constancia([{ clientId, cuits: [cuit] }]),
      ok(),
    );
    if (!launch.ok) throw new Error(`setup failed: ${launch.error}`);
    return prisma.operationJob.findFirstOrThrow({
      where: { runId: launch.runId, targetCuit: cuit },
    });
  }

  it("launches one run with one job per person holding Sistema registral and enqueues each", async () => {
    const a = await registralClient();
    const enqueue = ok();

    const result = await gestiones.launchGestion(
      userA,
      constancia([{ clientId: a, cuits: [OWN, REP_OK] }]),
      enqueue,
    );

    expect(result).toMatchObject({ ok: true, jobs: 2, notQueued: 0 });
    if (!result.ok) throw new Error("unreachable");
    const stored = await prisma.operationRun.findUniqueOrThrow({
      where: { id: result.runId },
      include: { jobs: true },
    });
    expect(stored).toMatchObject({
      userId: userA,
      operationType: "constancia-inscripcion",
      params: {},
    });
    expect(stored.jobs.map((j) => j.targetCuit).sort()).toEqual([OWN, REP_OK].sort());
    expect(enqueue).toHaveBeenCalledTimes(2);
    for (const job of stored.jobs) {
      expect(enqueue).toHaveBeenCalledWith({ jobId: job.id, clientId: a });
    }
  });

  it("refuses a person without the Sistema registral service and writes nothing", async () => {
    const a = await registralClient();
    const before = await counts();
    for (const cuit of [REP_NO, OTHER]) {
      const enqueue = ok();
      expect(
        await gestiones.launchGestion(
          userA,
          constancia([{ clientId: a, cuits: [OWN, cuit] }]),
          enqueue,
        ),
      ).toEqual({
        ok: false,
        error:
          "Alguna de las personas elegidas no se puede usar para la Constancia de inscripción.",
      });
      expect(enqueue).not.toHaveBeenCalled();
    }
    expect(await counts()).toEqual(before);
  });

  it("with the relations check off only the own person can be chosen", async () => {
    const a = await registralClient();
    await prisma.client.update({ where: { id: a }, data: { hasRelations: false } });
    const before = await counts();

    expect(
      await gestiones.launchGestion(userA, constancia([{ clientId: a, cuits: [REP_OK] }]), ok()),
    ).toMatchObject({ ok: false });
    expect(await counts()).toEqual(before);
    expect(
      await gestiones.launchGestion(userA, constancia([{ clientId: a, cuits: [OWN] }]), ok()),
    ).toMatchObject({ ok: true, jobs: 1 });
  });

  it("refuses another accountant's client and rejects kinds and dates per the schema", async () => {
    const mine = await registralClient();
    const theirs = await registralClient(userB, "30712345671", "Otro");
    const before = await counts();
    const cases: [unknown, string][] = [
      [
        constancia([{ clientId: theirs, cuits: ["30712345671"] }]),
        "No encontramos alguno de los clientes elegidos.",
      ],
      [
        constancia([{ clientId: mine, cuits: [OWN] }], { kinds: ["emitidos"] }),
        "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
      ],
      [
        constancia([{ clientId: mine, cuits: [OWN] }], period),
        "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
      ],
      [
        constancia([{ clientId: mine, cuits: [OWN] }], { dateFrom: "basura" }),
        "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
      ],
      [constancia([]), "Elegí al menos un cliente."],
      [
        constancia([{ clientId: mine, cuits: [OWN, OWN] }]),
        "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
      ],
      [
        { operation: "constancia-inscripcion" },
        "No pudimos lanzar la gestión. Revisá los datos e intentá de nuevo.",
      ],
    ];
    for (const [raw, error] of cases) {
      const enqueue = ok();
      expect(await gestiones.launchGestion(userA, raw, enqueue)).toEqual({ ok: false, error });
      expect(enqueue).not.toHaveBeenCalled();
    }
    expect(await counts()).toEqual(before);
  });

  it("lists the persons with Sistema registral and the Monotributista pill rule", async () => {
    const marked = await registralClient(userA, OWN, "Marcada");
    await prisma.client.update({
      where: { id: marked },
      data: { ivaCondition: "MONOTRIBUTISTA" },
    });
    const fromRun = await registralClient(userA, "30712345671", "Por constancia");
    const none = await registralClient(userA, "27333444559", "Sin nada");
    const job = await anyJob(fromRun, "30712345671");
    // Latest constancia says monotributista for the own person and for REP_OK.
    await certificate(job.id, fromRun, "30712345671", { monotributista: true });
    await certificate(job.id, fromRun, REP_OK, { monotributista: true });
    // An older "true" for REP_NO is overridden by the newest "false".
    await certificate(job.id, fromRun, REP_NO, {
      monotributista: true,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });
    await certificate(job.id, fromRun, REP_NO, { monotributista: false });

    const list = await launcherClients();
    const person = (clientId: string, cuit: string) =>
      list.find((c) => c.id === clientId)!.persons.find((p) => p.cuit === cuit)!;

    expect(person(marked, OWN)).toMatchObject({
      registral: true,
      monotributista: true,
      monotributistaWhy: "marked",
    });
    // A marking never reaches the represented persons.
    expect(person(marked, REP_OK)).toMatchObject({ registral: true, monotributista: false });
    expect(person(marked, REP_NO)).toMatchObject({ registral: false });
    expect(person(fromRun, "30712345671")).toMatchObject({
      monotributista: true,
      monotributistaWhy: "constancia",
    });
    expect(person(fromRun, REP_OK)).toMatchObject({
      monotributista: true,
      monotributistaWhy: "constancia",
    });
    expect(person(fromRun, REP_NO)).toMatchObject({
      monotributista: false,
      monotributistaWhy: null,
    });
    expect(person(none, "27333444559")).toMatchObject({
      monotributista: false,
      monotributistaWhy: null,
    });
  });

  it("computes each person's constancia from the latest Inscripción (never, vencida, vence pronto, vigente)", async () => {
    const a = await registralClient();
    const job = await anyJob(a, OWN);
    // Latest Inscripción for OWN is vencida; an older one was vigente and must not count.
    await certificate(job.id, a, OWN, {
      validUntil: "2027-06-01",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });
    await certificate(job.id, a, OWN, { validUntil: "2026-12-03" });
    await certificate(job.id, a, REP_OK, { validUntil: "2026-12-11" });
    // Opción - Monotributo never counts as the constancia.
    await certificate(job.id, a, REP_OK, {
      kind: "OPCION_MONOTRIBUTO",
      validUntil: "2030-01-01",
    });

    const persons = (await launcherClients()).find((c) => c.id === a)!.persons;
    const by = (cuit: string) => persons.find((p) => p.cuit === cuit)!.constancia;

    expect(by(OWN)).toEqual({ status: "expired", validUntil: "2026-12-03", daysLeft: -1 });
    expect(by(REP_OK)).toEqual({ status: "soon", validUntil: "2026-12-11", daysLeft: 7 });
    expect(by(REP_NO)).toEqual({ status: "never", validUntil: null, daysLeft: null });
    await certificate(job.id, a, REP_NO, { validUntil: "2026-12-12" });
    const later = (await launcherClients()).find((c) => c.id === a)!.persons;
    expect(later.find((p) => p.cuit === REP_NO)!.constancia.status).toBe("ok");
  });

  it("takes the vigencia from the Opción when the latest run printed no Inscripción", async () => {
    const a = await registralClient();
    // OWN: an old run printed the Inscripción; the latest one only the Opción (ARCA showed it
    // directly), so the Opción's vigencia is the person's constancia.
    const old = await anyJob(a, OWN);
    await certificate(old.id, a, OWN, {
      validUntil: "2026-12-03",
      createdAt: new Date("2026-11-01T00:00:00Z"),
    });
    const latest = await anyJob(a, OWN);
    await certificate(latest.id, a, OWN, {
      kind: "OPCION_MONOTRIBUTO",
      validUntil: "2027-01-03",
      monotributista: true,
    });
    // REP_OK only ever got the Opción.
    const only = await anyJob(a, REP_OK);
    await certificate(only.id, a, REP_OK, {
      kind: "OPCION_MONOTRIBUTO",
      validUntil: "2026-12-11",
      monotributista: true,
    });

    const persons = (await launcherClients()).find((c) => c.id === a)!.persons;
    const by = (cuit: string) => persons.find((p) => p.cuit === cuit)!;

    expect(by(OWN).constancia).toEqual({ status: "ok", validUntil: "2027-01-03", daysLeft: 30 });
    expect(by(REP_OK).constancia).toEqual({
      status: "soon",
      validUntil: "2026-12-11",
      daysLeft: 7,
    });
    expect(by(OWN).monotributistaWhy).toBe("constancia");
  });

  it("shows the detail with each PDF's vigencia and verificador, and the two notices", async () => {
    const unmarked = await registralClient(userA, OWN, "Sofía Alonso");
    const marked = await registralClient(userA, "30712345671", "Martín Gutiérrez");
    await prisma.client.update({
      where: { id: marked },
      data: { ivaCondition: "MONOTRIBUTISTA" },
    });
    const launch = await gestiones.launchGestion(
      userA,
      constancia([
        { clientId: unmarked, cuits: [OWN, REP_OK] },
        { clientId: marked, cuits: ["30712345671"] },
      ]),
      ok(),
    );
    if (!launch.ok) throw new Error("setup failed");
    const jobs = await prisma.operationJob.findMany({ where: { runId: launch.runId } });
    const jobOf = (clientId: string, cuit: string) =>
      jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
    for (const job of jobs) {
      await prisma.operationJob.update({
        where: { id: job.id },
        data: { status: "SUCCEEDED" },
      });
    }
    const asArca = (job: { id: string }, monotributista: boolean) =>
      prisma.operationJob.update({
        where: { id: job.id },
        data: { result: { targetCuit: "x", monotributista, documents: [] } },
      });
    const own = jobOf(unmarked, OWN);
    await asArca(own, true);
    const insId = await certificate(own.id, unmarked, OWN, {
      validUntil: "2027-01-03",
      verifier: "295048117336",
      monotributista: true,
    });
    const opcId = await certificate(own.id, unmarked, OWN, {
      kind: "OPCION_MONOTRIBUTO",
      validUntil: "2027-01-03",
      verifier: "295048117428",
      monotributista: true,
    });
    const rep = jobOf(unmarked, REP_OK);
    await asArca(rep, true);
    await certificate(rep.id, unmarked, REP_OK, {
      verifier: "604815273909",
      monotributista: true,
    });
    const stale = jobOf(marked, "30712345671");
    await asArca(stale, false);
    await certificate(stale.id, marked, "30712345671", {
      verifier: "658102934475",
      monotributista: false,
    });

    const detail = await detailOf(userA, launch.runId);

    expect(detail).toMatchObject({
      operationId: "constancia-inscripcion",
      operationLabel: "Descargar constancia de inscripción",
      files: 4,
      state: "completed",
    });
    const view = (clientId: string, cuit: string) =>
      detail!.jobs.find((j) => j.clientId === clientId && j.targetCuit === cuit)!;
    expect(view(unmarked, OWN)).toMatchObject({
      notice: "unmarked",
      monotributista: true,
    });
    expect(view(unmarked, OWN).documents).toEqual([
      {
        kind: "inscripcion",
        title: "Inscripción",
        state: "done",
        artifactId: insId,
        validUntil: "2027-01-03",
        verifier: "295048117336",
      },
      {
        kind: "opcion-monotributo",
        title: "Opción - Monotributo",
        state: "done",
        artifactId: opcId,
        validUntil: "2027-01-03",
        verifier: "295048117428",
      },
    ]);
    // A represented person has no marking to compare: no notice.
    expect(view(unmarked, REP_OK)).toMatchObject({ notice: null, monotributista: true });
    expect(view(unmarked, REP_OK).documents.map((d) => d.kind)).toEqual(["inscripcion"]);
    expect(view(marked, "30712345671")).toMatchObject({
      notice: "marked",
      monotributista: false,
    });
    expect(JSON.stringify(detail)).not.toContain(`${stale.id}/`);
  });

  it("shows a pending Inscripción for jobs in progress and the codes of failed ones", async () => {
    const a = await registralClient();
    const launch = await gestiones.launchGestion(
      userA,
      constancia([{ clientId: a, cuits: [OWN, REP_OK] }]),
      ok(),
    );
    if (!launch.ok) throw new Error("setup failed");
    const jobs = await prisma.operationJob.findMany({ where: { runId: launch.runId } });
    const own = jobs.find((j) => j.targetCuit === OWN)!;
    const rep = jobs.find((j) => j.targetCuit === REP_OK)!;
    await prisma.operationJob.update({
      where: { id: own.id },
      data: { status: "RUNNING", step: "OPERATION" },
    });
    await prisma.operationJob.update({
      where: { id: rep.id },
      data: {
        status: "FAILED",
        error: "La persona no tiene habilitado el servicio Sistema Registral en ARCA",
        errorCode: "SERVICE_NOT_ENABLED",
      },
    });

    const detail = await detailOf(userA, launch.runId);

    const ownView = detail!.jobs.find((j) => j.id === own.id)!;
    expect(ownView.documents).toEqual([
      {
        kind: "inscripcion",
        title: "Inscripción",
        state: "doing",
        artifactId: null,
        validUntil: null,
        verifier: null,
      },
    ]);
    expect(ownView.notice).toBeNull();
    const repView = detail!.jobs.find((j) => j.id === rep.id)!;
    expect(repView).toMatchObject({
      phase: "fail",
      retryable: false,
      advice: "relations",
      documents: [],
    });
  });

  it("lists the constancia gestión with its label and no period", async () => {
    const a = await registralClient();
    await gestiones.launchGestion(userA, constancia([{ clientId: a, cuits: [OWN] }]), ok());
    const [item] = await gestiones.listGestiones(userA);
    expect(item).toMatchObject({
      operationId: "constancia-inscripcion",
      operationLabel: "Descargar constancia de inscripción",
      texts: { gets: null, period: null },
    });
  });

  it("keeps the status and vigencia of a constancia job whose PDFs were deleted", async () => {
    const clientId = await newClient(userA, OWN, "Marcelo");
    const run = await prisma.operationRun.create({
      data: { userId: userA, operationType: "constancia-inscripcion", params: {} },
    });
    const job = await prisma.operationJob.create({
      data: { runId: run.id, clientId, targetCuit: OWN, status: "SUCCEEDED" },
    });
    await prisma.operationJob.update({
      where: { id: job.id },
      data: {
        filesDeletedAt: new Date(),
        result: { targetCuit: OWN, monotributista: false, documents: [] },
      },
    });
    await prisma.registrationCertificate.create({
      data: {
        jobId: job.id,
        clientId,
        targetCuit: OWN,
        kind: "INSCRIPCION",
        validUntil: new Date("2026-06-16T00:00:00Z"),
        verifier: "402957183610",
        artifactId: null,
        monotributista: false,
      },
    });

    const detail = await detailOf(userA, job.runId);

    expect(detail).toMatchObject({ files: 0, filesDeletedJobs: 1 });
    expect(detail!.jobs[0]).toMatchObject({ phase: "done", filesDeleted: true });
    expect(detail!.jobs[0]!.documents).toEqual([
      {
        kind: "inscripcion",
        title: "Inscripción",
        state: "done",
        artifactId: null,
        validUntil: "2026-06-16",
        verifier: "402957183610",
      },
    ]);
  });
});
