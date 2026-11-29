-- CreateEnum
CREATE TYPE "TemplateChannel" AS ENUM ('EMAIL', 'DOCUMENT', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "TemplateKind" AS ENUM ('ORDER_INTAKE', 'ORDER_PROGRESS', 'ORDER_DELIVERY', 'SALE_INVOICE', 'WARRANTY', 'GENERIC');

-- CreateTable
CREATE TABLE "document_templates" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "channel" "TemplateChannel" NOT NULL DEFAULT 'DOCUMENT',
    "kind" "TemplateKind" NOT NULL DEFAULT 'GENERIC',
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "footerNote" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_templates_key_key" ON "document_templates"("key");

-- CreateIndex
CREATE INDEX "document_templates_channel_kind_idx" ON "document_templates"("channel", "kind");

-- CreateIndex
CREATE INDEX "document_templates_isActive_idx" ON "document_templates"("isActive");

-- AddForeignKey
ALTER TABLE "document_templates" ADD CONSTRAINT "document_templates_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
