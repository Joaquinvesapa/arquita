-- CreateEnum
CREATE TYPE "IvaCondition" AS ENUM ('MONOTRIBUTISTA', 'RESPONSABLE_INSCRIPTO');

-- AlterTable: "ivaCondition" has no source of truth for existing clients, so it is added
-- NOT NULL WITHOUT a default on purpose. If "client" already has rows this statement fails
-- loudly (and the whole migration rolls back) instead of inventing a tax condition for a
-- real taxpayer. In that case, load the real values first (e.g. add the column as nullable,
-- fill it, then SET NOT NULL) before deploying.
ALTER TABLE "client" ADD COLUMN "ivaCondition" "IvaCondition" NOT NULL,
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

-- Preserve the previous state: archived clients become inactive.
UPDATE "client" SET "active" = ("archivedAt" IS NULL);

-- AlterTable
ALTER TABLE "client" DROP COLUMN "archivedAt";
