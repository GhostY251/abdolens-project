-- CreateEnum
CREATE TYPE "RadiologyExam" AS ENUM ('CT_ABDOMEN', 'ULTRASOUND_ABDOMEN', 'XRAY_ABDOMEN', 'MRCP', 'MRI_ABDOMEN', 'ERCP', 'CT_ENTEROGRAPHY', 'MR_ENTEROGRAPHY', 'UPPER_GI_SERIES', 'XRAY_CHEST', 'CT_CHEST');

-- CreateEnum
CREATE TYPE "RadiologyConclusion" AS ENUM ('NORMAL', 'ABNORMAL', 'CRITICAL');

-- CreateEnum
CREATE TYPE "RadiologyReportStatus" AS ENUM ('DRAFT', 'SIGNED');

-- CreateEnum
CREATE TYPE "RadiologyEventType" AS ENUM ('REPORT_SIGNED', 'REPORT_VOIDED', 'ADDENDUM_ADDED', 'URGENCY_RAISED', 'URGENCY_DOWNGRADED', 'REQUEST_CANCELLED', 'COMPLETED', 'REOPENED');

-- CreateTable
CREATE TABLE "RadiologyReport" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "exam" "RadiologyExam" NOT NULL,
    "status" "RadiologyReportStatus" NOT NULL DEFAULT 'DRAFT',
    "technique" TEXT,
    "findings" TEXT,
    "impression" TEXT,
    "conclusion" "RadiologyConclusion",
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "signedById" TEXT,
    "signedAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "RadiologyReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadiologyAddendum" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "addedById" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RadiologyAddendum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadiologyEvent" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "type" "RadiologyEventType" NOT NULL,
    "note" TEXT,
    "reportId" TEXT,
    "urgencyBefore" "UrgencyLevel",
    "urgencyAfter" "UrgencyLevel",
    "doneById" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RadiologyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RadiologyReport_admissionId_createdAt_idx" ON "RadiologyReport"("admissionId", "createdAt");

-- CreateIndex
CREATE INDEX "RadiologyAddendum_reportId_addedAt_idx" ON "RadiologyAddendum"("reportId", "addedAt");

-- CreateIndex
CREATE INDEX "RadiologyEvent_admissionId_doneAt_idx" ON "RadiologyEvent"("admissionId", "doneAt");

-- AddForeignKey
ALTER TABLE "RadiologyReport" ADD CONSTRAINT "RadiologyReport_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyReport" ADD CONSTRAINT "RadiologyReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyReport" ADD CONSTRAINT "RadiologyReport_signedById_fkey" FOREIGN KEY ("signedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyReport" ADD CONSTRAINT "RadiologyReport_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyAddendum" ADD CONSTRAINT "RadiologyAddendum_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "RadiologyReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyAddendum" ADD CONSTRAINT "RadiologyAddendum_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyEvent" ADD CONSTRAINT "RadiologyEvent_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyEvent" ADD CONSTRAINT "RadiologyEvent_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "RadiologyReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RadiologyEvent" ADD CONSTRAINT "RadiologyEvent_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
