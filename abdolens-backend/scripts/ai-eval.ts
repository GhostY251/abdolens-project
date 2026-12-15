// THE COURSE EVALUATION: how often does each configuration find the right disease?
//
//   npm run ai:eval -- --mode rag --limit 50
//   npm run ai:eval -- --mode simple --limit 359 --stage FINAL
//
//   --mode       retrieval   = no LLM: the similar-case vote alone (fast, a baseline)
//                simple      = MedGemma, patient data only                         (config 1)
//                structured  = MedGemma + a checklist of the 4 diseases             (config 2)
//                rag         = structured + similar confirmed cases (RAG)          (config 3)
//   --limit N    how many test patients (default 50; the test split has 359)
//   --stage      PHYSICAL | LAB | FINAL (default FINAL = everything: exam, labs, reports)
//   --weight W   rag only: 0 = the model's own probabilities, 1 = the vote only (default from .env)
//
// The test patients are hidden from the knowledge base (it only searches train + val), so a
// patient can never find himself. Results go to results_<mode>.csv in the same format as the
// earlier experiment (hadm_id,true,pred,top1_correct,hit_top3), plus Accuracy, Macro-F1 and
// top-3 hit rate on screen. Needs `npm run rag:ingest` first, and Ollama for every mode except
// "retrieval".
import "dotenv/config";
import { writeFileSync } from "node:fs";
import type { AiStage, Disease } from "../generated/prisma/enums.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { diagnose, type AiMode } from "../src/module/ai/chain.js";
import { datasetSnapshot } from "../src/module/ai/patient.js";
import { retrieve } from "../src/module/ai/retriever.js";
import { closeChunkStore } from "../src/module/ai/rag/vectorStore.js";
import { DISEASE_ORDER } from "../src/module/doctor/doctor.catalog.js";

const KNOWLEDGE = ["train", "val"];
const LABELS: Disease[] = ["CHOLECYSTITIS", "PANCREATITIS", "APPENDICITIS", "DIVERTICULITIS"];

function arg(name: string, fallback: string) {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1]! : fallback;
}

async function main() {
  const mode = arg("mode", "rag") as AiMode | "retrieval";
  const limit = Number(arg("limit", "50"));
  const stage = arg("stage", "FINAL").toUpperCase() as AiStage;
  const weightArg = process.argv.includes("--weight") ? Number(arg("weight", "0.5")) : undefined;
  if (!["retrieval", "simple", "structured", "rag"].includes(mode) || !(limit > 0) || !["PHYSICAL", "LAB", "FINAL"].includes(stage)) {
    console.error("Usage: npm run ai:eval -- --mode retrieval|simple|structured|rag [--limit 50] [--stage FINAL] [--weight 0.5]");
    process.exit(1);
  }

  // Same order every time (by dataset visit id), so two modes see the same patients.
  const patients = await prisma.ragCase.findMany({ where: { source: "DATASET", split: "test" }, orderBy: { datasetHadmId: "asc" }, take: limit });
  if (patients.length === 0) {
    console.error("No test patients in the knowledge base. Run: npm run rag:ingest -- <csv>");
    process.exit(1);
  }
  console.log(`Mode ${mode}, stage ${stage}, ${patients.length} test patients${mode === "rag" ? `, vote weight ${weightArg ?? env.AI_RETRIEVAL_WEIGHT}` : ""}.\n`);

  const rows: { hadmId: string; truth: Disease; ranked: Disease[]; failed: boolean }[] = [];
  const started = Date.now();
  for (const [index, row] of patients.entries()) {
    const snapshot = datasetSnapshot(row, stage);
    let ranked: Disease[] = [];
    let failed = false;
    try {
      if (mode === "retrieval") {
        const found = await retrieve(snapshot, { splits: KNOWLEDGE });
        ranked = DISEASE_ORDER.slice().sort((a, b) => (found.votes[b] ?? 0) - (found.votes[a] ?? 0));
      } else {
        const result = await diagnose(snapshot, { mode, retrieveOptions: { splits: KNOWLEDGE }, retrievalWeight: weightArg });
        ranked = [...result.answer.differentials].sort((a, b) => b.probability - a.probability).map((entry) => entry.disease);
      }
    } catch (error) {
      failed = true;
      console.log(`  ${row.datasetHadmId}: FAILED (${(error as Error).message})`);
    }
    rows.push({ hadmId: row.datasetHadmId ?? row.id, truth: row.disease, ranked, failed });
    if ((index + 1) % 10 === 0 || index + 1 === patients.length) {
      const right = rows.filter((done) => done.ranked[0] === done.truth).length;
      const seconds = (Date.now() - started) / 1000;
      console.log(`  ${index + 1}/${patients.length}  top-1 so far ${((right / rows.length) * 100).toFixed(1)}%  (${(seconds / (index + 1)).toFixed(1)}s per patient)`);
    }
  }

  // ---- metrics
  const n = rows.length;
  const top1 = rows.filter((row) => row.ranked[0] === row.truth).length / n;
  const top2 = rows.filter((row) => row.ranked.slice(0, 2).includes(row.truth)).length / n;
  const top3 = rows.filter((row) => row.ranked.slice(0, 3).includes(row.truth)).length / n;
  const perDisease = LABELS.map((disease) => {
    const tp = rows.filter((row) => row.truth === disease && row.ranked[0] === disease).length;
    const fp = rows.filter((row) => row.truth !== disease && row.ranked[0] === disease).length;
    const fn = rows.filter((row) => row.truth === disease && row.ranked[0] !== disease).length;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return { disease, total: tp + fn, right: tp, f1 };
  });
  const present = perDisease.filter((entry) => entry.total > 0);
  const macroF1 = present.reduce((sum, entry) => sum + entry.f1, 0) / (present.length || 1);

  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
  console.log(`\nResults (${mode}, stage ${stage}, ${n} patients, ${rows.filter((row) => row.failed).length} failed answers):`);
  console.log(`  Accuracy (top-1)  ${pct(top1)}`);
  console.log(`  Macro-F1          ${pct(macroF1)}`);
  console.log(`  Top-2 hit rate    ${pct(top2)}`);
  console.log(`  Top-3 hit rate    ${pct(top3)}`);
  for (const entry of perDisease) console.log(`    ${entry.disease.padEnd(15)} ${entry.right}/${entry.total} right   F1 ${pct(entry.f1)}`);
  const majority = Math.max(...LABELS.map((disease) => rows.filter((row) => row.truth === disease).length)) / n;
  console.log(`  (always guessing the most common disease would score ${pct(majority)})`);

  const file = `results_${mode}${stage === "FINAL" ? "" : `_${stage.toLowerCase()}`}.csv`;
  writeFileSync(
    file,
    ["hadm_id,true,pred,top1_correct,hit_top3", ...rows.map((row) => `${row.hadmId},${row.truth},${row.ranked[0] ?? ""},${row.ranked[0] === row.truth ? 1 : 0},${row.ranked.slice(0, 3).includes(row.truth) ? 1 : 0}`)].join("\n") + "\n",
  );
  console.log(`\nSaved ${file}`);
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
