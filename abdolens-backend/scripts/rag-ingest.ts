// Loads the dataset's full cases (the 2,400 patients that have radiology reports and one
// confirmed disease) into the AI knowledge base:
//   - each patient becomes one RagCase row (his numbers + his confirmed disease)
//   - each radiology report is cut into chunks (LangChain), embedded (Ollama) and stored in rag_chunks
//
//   npm run rag:ingest -- <path to global_abdominal_dataset.csv> [--limit 50] [--reset]
//
//   --limit N   only the first N full cases (a quick trial run)
//   --reset     delete everything that was loaded from the dataset, then load again from zero
//
// Safe to stop (Ctrl+C) and start again: patients that are already loaded are skipped.
// Needs Ollama running and the embedding model installed:  ollama pull embeddinggemma
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { chunkRadiology } from "../src/module/ai/rag/chunking.js";
import { readFullCases, rowToCase } from "../src/module/ai/rag/dataset.js";
import { ReportEmbeddings } from "../src/module/ai/rag/embeddings.js";
import { closeChunkStore, getChunkStore } from "../src/module/ai/rag/vectorStore.js";

const EXPECTED_FULL_CASES = 2400;

function usage(): never {
  console.error("Usage: npm run rag:ingest -- <path to global_abdominal_dataset.csv> [--limit 50] [--reset]");
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const limitAt = args.indexOf("--limit");
  const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : Number.POSITIVE_INFINITY;
  const reset = args.includes("--reset");
  const limitValueAt = limitAt >= 0 ? limitAt + 1 : -1; // the position of the number after --limit
  const csvPath = args.find((arg, index) => !arg.startsWith("--") && index !== limitValueAt);
  if (!csvPath || !(limit > 0)) usage();
  if (!existsSync(csvPath)) {
    console.error(`File not found: ${csvPath}`);
    process.exit(1);
  }

  // 1. Is Ollama running, is the embedding model installed, and does it return the number of
  //    numbers the rag_chunks table expects?
  console.log(`Checking the embedding model "${env.EMBED_MODEL}" on ${env.OLLAMA_BASE_URL} ...`);
  let size: number;
  try {
    size = (await new ReportEmbeddings().embedQuery("liver and gallbladder are normal")).length;
  } catch (error) {
    console.error(`Could not get an embedding from Ollama: ${(error as Error).message}`);
    console.error(`Is Ollama running? Is the model installed?   ollama pull ${env.EMBED_MODEL}`);
    process.exit(1);
  }
  if (size !== env.EMBED_DIM) {
    console.error(
      `The model gives ${size} numbers per text, but EMBED_DIM is ${env.EMBED_DIM} (and the rag_chunks column is vector(${env.EMBED_DIM})).`,
    );
    console.error("Use a model with the right size, or change EMBED_DIM and the vector(768) column together.");
    process.exit(1);
  }

  const store = getChunkStore();

  // 2. Fresh start if asked.
  if (reset) {
    console.log("--reset: deleting everything that came from the dataset ...");
    await store.delete({ filter: { source: "DATASET" } });
    await prisma.ragCase.deleteMany({ where: { source: "DATASET" } });
  }

  // 3. What is already loaded (so a second run continues where the first one stopped).
  const loadedBefore = new Set(
    (await prisma.ragCase.findMany({ where: { source: "DATASET" }, select: { datasetHadmId: true } })).map(
      (found) => found.datasetHadmId,
    ),
  );

  // 4. One full case at a time.
  const expected = Number.isFinite(limit) ? Math.min(limit, EXPECTED_FULL_CASES) : EXPECTED_FULL_CASES;
  const started = Date.now();
  let read = 0;
  let loaded = 0;
  let skipped = 0;
  let rejected = 0;
  let chunkTotal = 0;

  for await (const row of readFullCases(csvPath)) {
    if (read >= limit) break;
    read += 1;

    const patient = rowToCase(row);
    if (!patient) {
      rejected += 1; // no visit id, or not exactly one confirmed disease
      continue;
    }
    if (loadedBefore.has(patient.hadmId)) {
      skipped += 1;
      continue;
    }

    const caseId = randomUUID();
    // Cut the reports into chunks. The labels travel with every chunk into the database,
    // so a search hit can be traced back to its case, split and disease.
    const chunks = await chunkRadiology(patient.radiologyText, {
      source: "DATASET",
      caseId,
      hadmId: patient.hadmId,
      split: patient.split,
      disease: patient.disease,
    });

    // A patient left half-loaded by an earlier stop has no RagCase row yet but may already have
    // chunks: remove them first so nothing is stored twice.
    await store.delete({ filter: { hadmId: patient.hadmId } });
    // LangChain embeds every chunk (Ollama) and inserts the rows. Chunks go in BEFORE the case row,
    // so "the case row exists" always means "all its chunks exist".
    if (chunks.length) await store.addDocuments(chunks);

    await prisma.ragCase.create({
      data: {
        id: caseId,
        source: "DATASET",
        datasetHadmId: patient.hadmId,
        datasetSubjectId: patient.subjectId,
        split: patient.split,
        disease: patient.disease,
        age: patient.age,
        sex: patient.sex,
        features: patient.features,
        radiologyText: patient.radiologyText || null,
        radExamNames: patient.radExamNames,
      },
    });

    loaded += 1;
    chunkTotal += chunks.length;
    if (loaded % 25 === 0) {
      const seconds = (Date.now() - started) / 1000;
      const left = Math.max(0, expected - read);
      const minutes = Math.ceil((left / (loaded / seconds)) / 60);
      console.log(`  ${loaded} patients loaded (${chunkTotal} chunks), about ${minutes} min left`);
    }
  }

  // 5. Summary.
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\nDone in ${seconds}s. Read ${read} full cases: ${loaded} loaded, ${skipped} already there, ${rejected} rejected.`);
  const byDisease = await prisma.ragCase.groupBy({ by: ["disease"], where: { source: "DATASET" }, _count: true });
  const bySplit = await prisma.ragCase.groupBy({ by: ["split"], where: { source: "DATASET" }, _count: true });
  const chunkCount = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM rag_chunks`;
  console.log(`In the knowledge base now: ${byDisease.reduce((sum, row) => sum + row._count, 0)} patients, ${chunkCount[0]?.n ?? 0} chunks.`);
  console.log("  by disease:", byDisease.map((row) => `${row.disease} ${row._count}`).join(", "));
  console.log("  by split:  ", bySplit.map((row) => `${row.split ?? "none"} ${row._count}`).join(", "));
  console.log("Next: npm run rag:check -- --eval 100");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeChunkStore();
    await prisma.$disconnect();
  });