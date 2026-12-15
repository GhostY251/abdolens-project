-- CreateEnum
CREATE TYPE "LabTest" AS ENUM ('ALT', 'AST', 'ALP', 'GGT', 'BILIRUBIN_TOTAL', 'BILIRUBIN_DIRECT', 'ALBUMIN', 'INR', 'PT', 'PTT', 'LIPASE', 'AMYLASE', 'HEMOGLOBIN', 'PLATELETS', 'WBC', 'CRP', 'GLUCOSE', 'LACTATE', 'TROPONIN_T', 'CREATININE', 'BUN', 'SODIUM', 'POTASSIUM', 'CALCIUM', 'MAGNESIUM', 'PHOSPHATE');

-- CreateEnum
CREATE TYPE "LabEventType" AS ENUM ('URGENCY_RAISED', 'URGENCY_DOWNGRADED', 'FORWARDED_TO_RADIOLOGY', 'COMPLETED', 'REOPENED', 'BAY_ASSIGNED', 'BAY_RELEASED');

-- AlterEnum
ALTER TYPE "StepStatus" ADD VALUE 'IN_PROGRESS';

-- AlterTable
ALTER TABLE "PhysicalRecord" ADD COLUMN     "suggestedLabs" TEXT;

-- CreateTable
CREATE TABLE "LabReading" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "test" "LabTest" NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "enteredById" TEXT NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "LabReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabEvent" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "type" "LabEventType" NOT NULL,
    "note" TEXT,
    "urgencyBefore" "UrgencyLevel",
    "urgencyAfter" "UrgencyLevel",
    "alertSnapshot" JSONB,
    "doneById" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabReading_admissionId_test_enteredAt_idx" ON "LabReading"("admissionId", "test", "enteredAt");

-- CreateIndex
CREATE INDEX "LabEvent_admissionId_doneAt_idx" ON "LabEvent"("admissionId", "doneAt");

-- AddForeignKey
ALTER TABLE "LabReading" ADD CONSTRAINT "LabReading_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReading" ADD CONSTRAINT "LabReading_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReading" ADD CONSTRAINT "LabReading_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabEvent" ADD CONSTRAINT "LabEvent_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabEvent" ADD CONSTRAINT "LabEvent_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
