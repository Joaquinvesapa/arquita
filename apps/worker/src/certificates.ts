import type { SavedArtifact } from "@gestion-arca/arca";
import type { Prisma } from "@gestion-arca/db";
import { z } from "zod";

/** Id of the operation whose documents are stored as RegistrationCertificate rows. */
export const CONSTANCIA_OPERATION = "constancia-inscripcion";

const date = z.iso.date().nullable();

const resultSchema = z.object({
  targetCuit: z.string(),
  monotributista: z.boolean(),
  // Every constancia run prints at least one constancia: the Inscripción (S3, S5) or, when ARCA
  // shows a monotributista only that one, the Opción - Monotributo.
  documents: z
    .array(
      z.object({
        tipo: z.enum(["inscripcion", "opcion-monotributo"]),
        validFrom: date,
        validUntil: date,
        verifier: z.string().nullable(),
        issuedAt: z.string().nullable(),
        file: z.object({ path: z.string() }).loose(),
      }),
    )
    .min(1),
  warnings: z.array(z.string()).optional(),
});

const KINDS = {
  inscripcion: "INSCRIPCION",
  "opcion-monotributo": "OPCION_MONOTRIBUTO",
} as const;

export interface PlanCertificatesInput {
  operationType: string;
  result: unknown;
  job: { id: string; clientId: string; targetCuit: string };
  /** The job's stored artifacts, with the ids the rows link to. */
  artifacts: Array<Pick<SavedArtifact, "path"> & { id: string }>;
}

const day = (value: string | null): Date | null =>
  value ? new Date(`${value}T00:00:00.000Z`) : null;

/**
 * Rows to insert for a succeeded job: one per document of a constancia result, none for other
 * operations. Throws on a malformed result or a document without a saved artifact, so the caller
 * can abort before anything is written.
 */
export function planCertificates(
  input: PlanCertificatesInput,
): Prisma.RegistrationCertificateCreateManyInput[] {
  if (input.operationType !== CONSTANCIA_OPERATION) return [];
  const result = resultSchema.parse(input.result);
  // Second guard behind the operation's "Representando a" check.
  if (result.targetCuit !== input.job.targetCuit) {
    throw new Error("Constancia result for another CUIT than the job");
  }
  const idByPath = new Map(input.artifacts.map((a) => [a.path, a.id]));
  return result.documents.map((doc) => {
    const artifactId = idByPath.get(doc.file.path);
    if (!artifactId) throw new Error(`Constancia document without a saved artifact`);
    return {
      jobId: input.job.id,
      clientId: input.job.clientId,
      targetCuit: input.job.targetCuit,
      kind: KINDS[doc.tipo],
      validFrom: day(doc.validFrom),
      validUntil: day(doc.validUntil),
      verifier: doc.verifier,
      issuedAt: doc.issuedAt,
      artifactId,
      monotributista: result.monotributista,
    };
  });
}
