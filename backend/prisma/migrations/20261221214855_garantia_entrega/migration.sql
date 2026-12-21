-- AlterTable
ALTER TABLE "order_warranty_cases" ADD COLUMN     "deliveryNote" TEXT,
ADD COLUMN     "surchargePaid" BOOLEAN,
ADD COLUMN     "surchargePaymentMethod" "PaymentMethod";
