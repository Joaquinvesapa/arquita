-- CreateEnum
CREATE TYPE "RegistrationCertificateKind" AS ENUM ('INSCRIPCION', 'OPCION_MONOTRIBUTO');

-- CreateTable
CREATE TABLE "registrationCertificates" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "targetCuit" TEXT NOT NULL,
    "kind" "RegistrationCertificateKind" NOT NULL,
    "validFrom" DATE,
    "validUntil" DATE,
    "verifier" TEXT,
    "issuedAt" TEXT,
    "artifactId" TEXT NOT NULL,
    "monotributista" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registrationCertificates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "registrationCertificates_artifactId_key" ON "registrationCertificates"("artifactId");

-- CreateIndex
CREATE INDEX "registrationCertificates_jobId_idx" ON "registrationCertificates"("jobId");

-- CreateIndex
CREATE INDEX "registrationCertificates_clientId_targetCuit_kind_createdAt_idx" ON "registrationCertificates"("clientId", "targetCuit", "kind", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "registrationCertificates" ADD CONSTRAINT "registrationCertificates_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "operation_job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrationCertificates" ADD CONSTRAINT "registrationCertificates_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrationCertificates" ADD CONSTRAINT "registrationCertificates_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "artifact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

