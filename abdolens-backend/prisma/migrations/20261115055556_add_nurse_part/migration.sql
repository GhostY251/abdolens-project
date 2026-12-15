-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "ArrivalMode" AS ENUM ('WALK_IN', 'EMS');

-- CreateEnum
CREATE TYPE "UrgencyLevel" AS ENUM ('STANDARD', 'URGENT', 'CRITICAL');

-- CreateEnum
CREATE TYPE "StepStatus" AS ENUM ('NOT_REQUESTED', 'PENDING', 'DONE');

-- CreateEnum
CREATE TYPE "Symptom" AS ENUM ('ABDOMINAL_PAIN', 'NAUSEA_VOMITING', 'FEVER', 'DIARRHEA', 'CONSTIPATION', 'DYSURIA', 'JAUNDICE');

-- CreateEnum
CREATE TYPE "RedFlag" AS ENUM ('RIGID_ABDOMEN', 'HEMATEMESIS', 'SEVERE_DISTENSION', 'SYNCOPE');

-- CreateEnum
CREATE TYPE "PainLocation" AS ENUM ('RUQ', 'LUQ', 'RLQ', 'LLQ', 'EPIGASTRIC', 'PERIUMBILICAL', 'SUPRAPUBIC', 'DIFFUSE');

-- CreateEnum
CREATE TYPE "AllergySeverity" AS ENUM ('MILD', 'MODERATE', 'SEVERE');

-- CreateEnum
CREATE TYPE "AssessmentSource" AS ENUM ('NURSE', 'RULES', 'AI');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "BayStatus" AS ENUM ('FREE', 'OCCUPIED');

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "mrn" TEXT NOT NULL,
    "nationalId" TEXT,
    "fullName" TEXT NOT NULL,
    "dateOfBirth" DATE NOT NULL,
    "sex" "Sex" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientAllergy" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "substance" TEXT NOT NULL,
    "reaction" TEXT,
    "severity" "AllergySeverity" NOT NULL,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "PatientAllergy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bay" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "pod" TEXT,
    "status" "BayStatus" NOT NULL DEFAULT 'FREE',

    CONSTRAINT "Bay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Admission" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "arrivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "arrivalMode" "ArrivalMode" NOT NULL,
    "urgency" "UrgencyLevel" NOT NULL DEFAULT 'STANDARD',
    "labStatus" "StepStatus" NOT NULL DEFAULT 'PENDING',
    "radiologyStatus" "StepStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "bayId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Admission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhysicalRecord" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "chiefComplaint" TEXT NOT NULL,
    "onsetHoursAgo" DOUBLE PRECISION,
    "symptoms" "Symptom"[] DEFAULT ARRAY[]::"Symptom"[],
    "painScore" INTEGER,
    "painLocation" "PainLocation"[] DEFAULT ARRAY[]::"PainLocation"[],
    "redFlags" "RedFlag"[] DEFAULT ARRAY[]::"RedFlag"[],
    "otherFindings" TEXT,
    "heartRate" INTEGER,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "temperatureC" DOUBLE PRECISION,
    "spo2" INTEGER,
    "fio2Percent" INTEGER DEFAULT 21,
    "respiratoryRate" INTEGER,
    "heightInches" DOUBLE PRECISION,
    "weightLbs" DOUBLE PRECISION,
    "bmi" DOUBLE PRECISION,
    "signedById" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhysicalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TriageAssessment" (
    "id" TEXT NOT NULL,
    "physicalRecordId" TEXT NOT NULL,
    "source" "AssessmentSource" NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DONE',
    "level" "UrgencyLevel",
    "reasons" JSONB,
    "note" TEXT,
    "aiModel" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TriageAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Patient_mrn_key" ON "Patient"("mrn");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_nationalId_key" ON "Patient"("nationalId");

-- CreateIndex
CREATE INDEX "Patient_fullName_dateOfBirth_idx" ON "Patient"("fullName", "dateOfBirth");

-- CreateIndex
CREATE INDEX "PatientAllergy_patientId_idx" ON "PatientAllergy"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "Bay_code_key" ON "Bay"("code");

-- CreateIndex
CREATE INDEX "Admission_labStatus_urgency_arrivedAt_idx" ON "Admission"("labStatus", "urgency", "arrivedAt");

-- CreateIndex
CREATE INDEX "Admission_radiologyStatus_urgency_arrivedAt_idx" ON "Admission"("radiologyStatus", "urgency", "arrivedAt");

-- CreateIndex
CREATE INDEX "Admission_patientId_arrivedAt_idx" ON "Admission"("patientId", "arrivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PhysicalRecord_admissionId_version_key" ON "PhysicalRecord"("admissionId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "TriageAssessment_physicalRecordId_source_key" ON "TriageAssessment"("physicalRecordId", "source");

-- AddForeignKey
ALTER TABLE "PatientAllergy" ADD CONSTRAINT "PatientAllergy_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientAllergy" ADD CONSTRAINT "PatientAllergy_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_bayId_fkey" FOREIGN KEY ("bayId") REFERENCES "Bay"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhysicalRecord" ADD CONSTRAINT "PhysicalRecord_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhysicalRecord" ADD CONSTRAINT "PhysicalRecord_signedById_fkey" FOREIGN KEY ("signedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriageAssessment" ADD CONSTRAINT "TriageAssessment_physicalRecordId_fkey" FOREIGN KEY ("physicalRecordId") REFERENCES "PhysicalRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriageAssessment" ADD CONSTRAINT "TriageAssessment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
