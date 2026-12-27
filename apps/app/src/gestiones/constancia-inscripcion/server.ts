import "server-only";
import { constanciaInscripcion } from "@arquita/arca/operations/constancia-inscripcion";
import { prisma } from "@arquita/db";
import { z } from "zod";

import type { GestionJobView } from "@/lib/gestiones";

import { sistemaRegistralServer } from "../sistema-registral-server.ts";
import { constanciaMismatch } from "./vigencia.ts";

export const constanciaServer = sistemaRegistralServer(
  constanciaInscripcion,
  "Alguna de las personas elegidas no se puede usar para la Constancia de inscripción.",
);

/** One PDF of a job: the card of design/constancia-inscripcion/02. */
export interface DocumentView {
  kind: "inscripcion" | "opcion-monotributo";
  title: string;
  state: "done" | "doing" | "wait";
  /** Download id; null until the PDF exists or once retention deleted it. */
  artifactId: string | null;
  /** ISO date; null when ARCA's page did not show it. */
  validUntil: string | null;
  verifier: string | null;
}

export interface ConstanciaJob {
  /** Inscripción first, then Opción - Monotributo. */
  documents: DocumentView[];
  /** ARCA showed this person as monotributista. */
  monotributista: boolean;
  /** Informative mismatch between the client's marking and ARCA (S6); the job stays successful. */
  notice: "unmarked" | "marked" | null;
}

const resultSchema = z.object({ monotributista: z.boolean() });

const PENDING = {
  kind: "inscripcion",
  title: "Inscripción",
  artifactId: null,
  validUntil: null,
  verifier: null,
} as const;

/** The constancias of the jobs of a run the accountant owns, by job id. */
export async function loadConstancias(
  jobs: readonly GestionJobView[],
): Promise<Map<string, ConstanciaJob>> {
  const rows = await prisma.registrationCertificate.findMany({
    where: { jobId: { in: jobs.map((job) => job.id) } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      jobId: true,
      artifactId: true,
      kind: true,
      validUntil: true,
      verifier: true,
      monotributista: true,
    },
  });
  return new Map(
    jobs.map((job): [string, ConstanciaJob] => {
      if (job.phase === "fail") {
        return [job.id, { documents: [], monotributista: false, notice: null }];
      }
      if (job.phase !== "done") {
        const state = job.phase === "down" ? "doing" : "wait";
        return [
          job.id,
          { documents: [{ ...PENDING, state }], monotributista: false, notice: null },
        ];
      }
      const certs = rows
        .filter((row) => row.jobId === job.id)
        .toSorted((a, b) => Number(a.kind !== "INSCRIPCION") - Number(b.kind !== "INSCRIPCION"));
      const stored = resultSchema.safeParse(job.result);
      const monotributista = stored.success
        ? stored.data.monotributista
        : certs.some((cert) => cert.monotributista);
      return [
        job.id,
        {
          documents: certs.map((cert) => ({
            kind: cert.kind === "INSCRIPCION" ? "inscripcion" : "opcion-monotributo",
            title: cert.kind === "INSCRIPCION" ? "Inscripción" : "Opción - Monotributo",
            state: "done",
            artifactId: cert.artifactId,
            validUntil: cert.validUntil?.toISOString().slice(0, 10) ?? null,
            verifier: cert.verifier,
          })),
          monotributista,
          notice: constanciaMismatch({
            own: job.own,
            marked: job.ivaCondition === "MONOTRIBUTISTA",
            arca: monotributista,
          }),
        },
      ];
    }),
  );
}
