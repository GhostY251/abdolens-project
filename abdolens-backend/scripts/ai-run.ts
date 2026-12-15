// Runs the AI ONCE for one visit and prints what it read and what it answered.
// Handy to watch the AI work without the worker (e.g. with AI_WORKER_ENABLED=false).
//
//   npm run ai:run -- <admissionId>          (the id is in the doctor's URL, or in Prisma Studio)
//   npm run ai:run -- <admissionId> --save   also saves the answer for the doctor's screen
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { diagnose } from "../src/module/ai/chain.js";
import { describePatient, loadAdmissionSnapshot } from "../src/module/ai/patient.js";
import { closeChunkStore } from "../src/module/ai/rag/vectorStore.js";
import { votesLine } from "../src/module/ai/retriever.js";
import { runJob } from "../src/module/ai/worker.js";

async function main() {
  const admissionId = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
  if (!admissionId) {
    console.error("Usage: npm run ai:run -- <admissionId> [--save]");
    process.exit(1);
  }
  const patient = await loadAdmissionSnapshot(admissionId);
  if (!patient) {
    console.error("No such visit, or the nurse has not saved the exam yet.");
    process.exit(1);
  }
  console.log(`Stage: ${patient.stage}\n\n--- What the AI reads ---\n${describePatient(patient)}\n`);

  if (process.argv.includes("--save")) {
    const outcome = await runJob({ admissionId, stage: patient.stage });
    console.log(`Saved for the doctor: ${outcome}`);
    return;
  }
  const started = Date.now();
  const result = await diagnose(patient);
  console.log(`--- Similar cases (vote: ${votesLine(result.retrieval?.votes ?? {})}) ---`);
  for (const card of result.retrieval?.cards ?? []) console.log(`  ${card.disease.padEnd(15)} ${card.similarity.toFixed(2)} via ${card.via}${card.contrast ? " (contrast)" : ""}`);
  console.log("\n--- Answer (model mixed with the vote) ---");
  for (const entry of result.answer.differentials) {
    const model = result.modelAnswer.differentials.find((m) => m.disease === entry.disease)?.probability ?? 0;
    console.log(`  ${entry.disease.padEnd(15)} ${(entry.probability * 100).toFixed(0).padStart(3)}%   (model alone ${(model * 100).toFixed(0)}%)  ${entry.reason ?? ""}`);
  }
  console.log(`\nSupports: ${result.answer.supports?.map((e) => `[${e.source}] ${e.text}`).join(" | ")}`);
  console.log(`Against:  ${result.answer.against?.map((e) => `[${e.source}] ${e.text}`).join(" | ")}`);
  console.log(`Tests:    ${result.answer.nextTests?.join(" | ")}`);
  console.log(`Summary:  ${result.answer.summary ?? ""}`);
  console.log(`\n${result.aiModel}, ${result.attempts} attempt(s), ${((Date.now() - started) / 1000).toFixed(1)}s. Not saved (add --save).`);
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
