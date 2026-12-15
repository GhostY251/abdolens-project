-- CreateEnum
CREATE TYPE "Disease" AS ENUM ('CHOLECYSTITIS', 'PANCREATITIS', 'APPENDICITIS', 'DIVERTICULITIS', 'OTHER');

-- CreateEnum
CREATE TYPE "AiStage" AS ENUM ('PHYSICAL', 'LAB', 'FINAL');

-- CreateEnum
CREATE TYPE "DecisionKind" AS ENUM ('DIAGNOSIS', 'CLOSED_WITHOUT_DIAGNOSIS');

-- CreateEnum
CREATE TYPE "CloseReason" AS ENUM ('LEFT_BEFORE_SEEN', 'TRANSFERRED', 'ENTERED_IN_ERROR', 'OTHER');

-- CreateEnum
CREATE TYPE "DoctorEventType" AS ENUM ('CASE_TAKEN', 'CASE_RELEASED', 'RADIOLOGY_REQUESTED');

-- AlterTable
ALTER TABLE "Admission" ADD COLUMN     "attendingAt" TIMESTAMP(3),
ADD COLUMN     "attendingId" TEXT;

-- AlterTable
ALTER TABLE "Staff" ADD COLUMN     "activeSessionExpiresAt" TIMESTAMP(3),
ADD COLUMN     "activeSessionJti" TEXT,
ADD COLUMN     "lastSeenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AiDiagnosis" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "stage" "AiStage" NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'PENDING',
    "differentials" JSONB,
    "supports" JSONB,
    "against" JSONB,
    "nextTests" JSONB,
    "summary" TEXT,
    "aiModel" TEXT,
    "errorNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiDiagnosis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorDecision" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "kind" "DecisionKind" NOT NULL,
    "finalDisease" "Disease",
    "finalOtherText" TEXT,
    "closeReason" "CloseReason",
    "note" TEXT,
    "aiDiagnosisId" TEXT,
    "aiStage" "AiStage",
    "aiTopDisease" "Disease",
    "aiTopProbability" DOUBLE PRECISION,
    "aiRankOfFinal" INTEGER,
    "agreed" BOOLEAN,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorAmendment" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "finalDisease" "Disease" NOT NULL,
    "finalOtherText" TEXT,
    "reason" TEXT NOT NULL,
    "amendedById" TEXT NOT NULL,
    "amendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorAmendment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorEvent" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "type" "DoctorEventType" NOT NULL,
    "note" TEXT,
    "exam" "RadiologyExam",
    "doneById" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiDiagnosis_admissionId_createdAt_idx" ON "AiDiagnosis"("admissionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DoctorDecision_admissionId_key" ON "DoctorDecision"("admissionId");

-- CreateIndex
CREATE INDEX "DoctorDecision_decidedAt_idx" ON "DoctorDecision"("decidedAt");

-- CreateIndex
CREATE INDEX "DoctorAmendment_decisionId_amendedAt_idx" ON "DoctorAmendment"("decisionId", "amendedAt");

-- CreateIndex
CREATE INDEX "DoctorEvent_admissionId_doneAt_idx" ON "DoctorEvent"("admissionId", "doneAt");

-- CreateIndex
CREATE INDEX "Admission_closeAt_urgency_arrivedAt_idx" ON "Admission"("closeAt", "urgency", "arrivedAt");

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_attendingId_fkey" FOREIGN KEY ("attendingId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiDiagnosis" ADD CONSTRAINT "AiDiagnosis_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorDecision" ADD CONSTRAINT "DoctorDecision_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorDecision" ADD CONSTRAINT "DoctorDecision_aiDiagnosisId_fkey" FOREIGN KEY ("aiDiagnosisId") REFERENCES "AiDiagnosis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorDecision" ADD CONSTRAINT "DoctorDecision_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorAmendment" ADD CONSTRAINT "DoctorAmendment_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "DoctorDecision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorAmendment" ADD CONSTRAINT "DoctorAmendment_amendedById_fkey" FOREIGN KEY ("amendedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorEvent" ADD CONSTRAINT "DoctorEvent_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorEvent" ADD CONSTRAINT "DoctorEvent_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
