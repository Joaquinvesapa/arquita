-- DropForeignKey
ALTER TABLE "registrationCertificates" DROP CONSTRAINT "registrationCertificates_artifactId_fkey";

-- AlterTable
ALTER TABLE "artifact" ADD COLUMN     "deleteAfter" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "operation_job" ADD COLUMN     "filesDeletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "registrationCertificates" ALTER COLUMN "artifactId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "artifact_deleteAfter_idx" ON "artifact"("deleteAfter");

-- AddForeignKey
ALTER TABLE "registrationCertificates" ADD CONSTRAINT "registrationCertificates_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill the deletion date of files saved before retention existed (same rules the worker
-- applies to new files; see packages/arca/src/retention.ts).
-- Mis Comprobantes csv/xlsx: 6 months (183 days) after they were saved.
UPDATE "artifact"
SET "deleteAfter" = "createdAt" + INTERVAL '183 days'
WHERE "deleteAfter" IS NULL
  AND "kind" IN (
    'mis-comprobantes-emitidos-csv',
    'mis-comprobantes-emitidos-xlsx',
    'mis-comprobantes-recibidos-csv',
    'mis-comprobantes-recibidos-xlsx'
  );

-- Constancia PDFs: 90 days after their vigencia ends; without vigencia, 120 days after saved.
UPDATE "artifact" AS a
SET "deleteAfter" = COALESCE(
  (
    SELECT rc."validUntil"::timestamp + INTERVAL '90 days'
    FROM "registrationCertificates" AS rc
    WHERE rc."artifactId" = a."id" AND rc."validUntil" IS NOT NULL
  ),
  a."createdAt" + INTERVAL '120 days'
)
WHERE a."deleteAfter" IS NULL
  AND a."kind" IN ('constancia-inscripcion-pdf', 'constancia-opcion-monotributo-pdf');
