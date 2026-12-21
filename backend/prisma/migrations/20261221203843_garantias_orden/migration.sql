-- CreateEnum
CREATE TYPE "WarrantyCaseStatus" AS ENUM ('OPEN', 'RESOLVED');

-- AlterTable
ALTER TABLE "order_evidences" ADD COLUMN     "warrantyCaseId" UUID;

-- AlterTable
ALTER TABLE "order_parts" ADD COLUMN     "replacesPartId" UUID,
ADD COLUMN     "warrantyCaseId" UUID;

-- AlterTable
ALTER TABLE "order_status_history" ADD COLUMN     "warrantyCaseId" UUID;

-- CreateTable
CREATE TABLE "order_warranty_cases" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "WarrantyCaseStatus" NOT NULL DEFAULT 'OPEN',
    "reason" TEXT NOT NULL,
    "diagnosis" TEXT,
    "solution" TEXT,
    "recommendations" TEXT,
    "openedById" UUID,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "deliveredToName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_warranty_cases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_warranty_cases_orderId_status_idx" ON "order_warranty_cases"("orderId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "order_warranty_cases_orderId_sequence_key" ON "order_warranty_cases"("orderId", "sequence");

-- CreateIndex
CREATE INDEX "order_parts_warrantyCaseId_idx" ON "order_parts"("warrantyCaseId");

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_warrantyCaseId_fkey" FOREIGN KEY ("warrantyCaseId") REFERENCES "order_warranty_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_warranty_cases" ADD CONSTRAINT "order_warranty_cases_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "service_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_warranty_cases" ADD CONSTRAINT "order_warranty_cases_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_evidences" ADD CONSTRAINT "order_evidences_warrantyCaseId_fkey" FOREIGN KEY ("warrantyCaseId") REFERENCES "order_warranty_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_parts" ADD CONSTRAINT "order_parts_warrantyCaseId_fkey" FOREIGN KEY ("warrantyCaseId") REFERENCES "order_warranty_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_parts" ADD CONSTRAINT "order_parts_replacesPartId_fkey" FOREIGN KEY ("replacesPartId") REFERENCES "order_parts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
