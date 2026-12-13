-- AlterTable
ALTER TABLE "client" ADD COLUMN     "hasRelations" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "relationsSyncError" TEXT,
ADD COLUMN     "relationsSyncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "clientsRepresentees" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "cuit" TEXT NOT NULL,
    "name" TEXT,
    "services" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clientsRepresentees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clientsRepresentees_clientId_idx" ON "clientsRepresentees"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "clientsRepresentees_clientId_cuit_key" ON "clientsRepresentees"("clientId", "cuit");

-- AddForeignKey
ALTER TABLE "clientsRepresentees" ADD CONSTRAINT "clientsRepresentees_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: targetCuit is added nullable, backfilled with the job's client CUIT
-- (every existing job acted on the client's own person), then made required.
ALTER TABLE "operation_job" ADD COLUMN     "targetCuit" TEXT;

UPDATE "operation_job" AS j
SET "targetCuit" = c."cuit"
FROM "client" AS c
WHERE c."id" = j."clientId";

ALTER TABLE "operation_job" ALTER COLUMN "targetCuit" SET NOT NULL;

-- DropIndex
DROP INDEX "operation_job_runId_clientId_key";

-- CreateIndex
CREATE UNIQUE INDEX "operation_job_runId_clientId_targetCuit_key" ON "operation_job"("runId", "clientId", "targetCuit");
