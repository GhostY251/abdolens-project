-- The AI answer keeps what the similar-patient search found (shown to the doctor).
ALTER TABLE "AiDiagnosis" ADD COLUMN "retrieval" JSONB;

-- MRN numbers (P-000001...) come from this sequence (src/module/nurse/nurse.service.ts).
-- It was a manual SQL step before; IF NOT EXISTS makes it safe on a database that already has it.
CREATE SEQUENCE IF NOT EXISTS patient_mrn_seq START 1;

-- The worker looks for the newest AI row of a visit.
CREATE INDEX IF NOT EXISTS "AiDiagnosis_status_createdAt_idx" ON "AiDiagnosis"("status", "createdAt");
