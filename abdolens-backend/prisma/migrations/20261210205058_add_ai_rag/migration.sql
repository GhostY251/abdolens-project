CREATE EXTENSION IF NOT EXISTS vector;
-- CreateEnum
CREATE TYPE "RagSource" AS ENUM ('DATASET', 'HOSPITAL');

-- CreateTable
CREATE TABLE "RagCase" (
    "id" TEXT NOT NULL,
    "source" "RagSource" NOT NULL DEFAULT 'DATASET',
    "datasetHadmId" TEXT,
    "datasetSubjectId" TEXT,
    "split" TEXT,
    "disease" "Disease" NOT NULL,
    "age" INTEGER,
    "sex" "Sex",
    "features" JSONB NOT NULL,
    "radiologyText" TEXT,
    "radExamNames" TEXT,
    "admissionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RagCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rag_chunks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "content" TEXT,
    "metadata" JSONB,
    "vector" vector(768),

    CONSTRAINT "rag_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RagCase_datasetHadmId_key" ON "RagCase"("datasetHadmId");

-- CreateIndex
CREATE INDEX "RagCase_source_split_idx" ON "RagCase"("source", "split");
