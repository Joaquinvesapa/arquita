-- AlterTable
ALTER TABLE "arca_credential" ADD COLUMN     "sessionCiphertext" TEXT,
ADD COLUMN     "sessionSavedAt" TIMESTAMP(3);
