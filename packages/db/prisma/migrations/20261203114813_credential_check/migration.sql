-- CreateEnum
CREATE TYPE "OperationJobStep" AS ENUM ('WAITING', 'LOGIN', 'OPERATION');

-- AlterTable
ALTER TABLE "arca_credential" ADD COLUMN     "lastLoginError" TEXT;

-- AlterTable
ALTER TABLE "operation_job" ADD COLUMN     "step" "OperationJobStep";
