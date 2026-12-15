// Is the AI knowledge base ready, and does the search find sensible things?
//
//   npm run rag:check                 health check + 4 demo searches
//   npm run rag:check -- --eval 100   also: how often does the report search ALONE name the right
//                                     disease for 100 patients it has never seen (the "test" split)?
//
// Run it after rag:ingest. Nothing here changes any data.
import "dotenv/config";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { chunkRadiology } from "../src/module/ai/rag/chunking.js";
import { ReportEmbeddings } from "../src/module/ai/rag/embeddings.js";
import { bestCases, diseaseVotes, searchChunks, type ChunkHit } from "../src/module/ai/rag/search.js";
import { closeChunkStore } from "../src/module/ai/rag/vectorStore.js";

let problems = 0;
const ok = (text: string) => console.log(`  OK       ${text}`);
const bad = (text: string) => {
  problems += 1;
  console.log(`  PROBLEM  ${text}`);
};

// Four short report sentences, written without the disease names, one per disease.
const DEMO_QUERIES = [
  "Gallbladder wall thickening with pericholecystic fluid and multiple gallstones.",
  "Peripancreatic fat stranding with edematous enlargement of the pancreas.",
  "Dilated appendix measuring 11 mm with periappendiceal fat stranding and an appendicolith.",
  "Sigmoid colon diverticula with adjacent wall thickening and pericolonic fat stranding.",
];

async function checkOllama() {
  console.log(`\n1. Ollama (${env.OLLAMA_BASE_URL})`);

  try {
    const response = await fetch(`${env.OLLAMA_BASE_URL}/api/tags`);
    const tags = (await response.json()) as { models?: { name: string }[] };
    const names = (tags.models ?? []).map((model) => model.name);
    const has = (model: string) => names.includes(model) || names.includes(`${model}:latest`);
    ok("Ollama answers");
    if (has(env.EMBED_MODEL)) ok(`embedding model "${env.EMBED_MODEL}" is installed`);
    else bad(`embedding model "${env.EMBED_MODEL}" is not installed. Run: ollama pull ${env.EMBED_MODEL}`);
    if (has(env.OLLAMA_MODEL)) ok(`answer model "${env.OLLAMA_MODEL}" is installed`);
    else bad(`answer model "${env.OLLAMA_MODEL}" is not installed (needed in the next step). Installed: ${names.join(", ") || "none"}`);
  } catch (error) {
    bad(`cannot reach Ollama: ${(error as Error).message}. Start Ollama first.`);
    return;
  }
  try {
    const size = (await new ReportEmbeddings().embedQuery("test")).length;
    if (size === env.EMBED_DIM) ok(`one embedding = ${size} numbers, as the database column expects`);
    else bad(`one embedding = ${size} numbers, but EMBED_DIM is ${env.EMBED_DIM}`);
  } catch (error) {
    bad(`the embedding model did not answer: ${(error as Error).message}`);
  }
}

async function checkDatabase() {
  console.log("\n2. Database");
  const extension = await prisma.$queryRaw<{ extversion: string }[]>`SELECT extversion FROM pg_extension WHERE extname = 'vector'`;
  if (extension[0]) ok(`pgvector is installed (version ${extension[0].extversion})`);
  else bad("pgvector is not installed in this database (the migration needs CREATE EXTENSION IF NOT EXISTS vector;)");

  const cases = await prisma.ragCase.groupBy({ by: ["split", "disease"], where: { source: "DATASET" }, _count: true });
  const chunkCount = (await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM rag_chunks`)[0]?.n ?? 0;
  const caseCount = cases.reduce((sum, row) => sum + row._count, 0);

  if (caseCount === 0 || chunkCount === 0) {
    bad(`the knowledge base is empty (${caseCount} patients, ${chunkCount} chunks). Run: npm run rag:ingest -- <csv file>`);
    return;
  }
  ok(`${caseCount} patients and ${chunkCount} chunks are loaded`);
  for (const split of ["train", "val", "test"]) {
    const rows = cases.filter((row) => row.split === split);
    const total = rows.reduce((sum, row) => sum + row._count, 0);
    console.log(`           ${split.padEnd(5)} ${String(total).padStart(5)}   ${rows.map((row) => `${row.disease} ${row._count}`).join(", ")}`);
  }
}

async function demoSearches() {
  console.log("\n3. Demo searches (the top 3 chunks for each sentence)");
  for (const query of DEMO_QUERIES) {
    console.log(`\n  "${query}"`);
    const hits = await searchChunks(query, { k: 3 });
    if (!hits.length) bad("the search returned nothing");
    for (const hit of hits) {
      console.log(`    ${hit.score.toFixed(3)}  ${hit.disease.padEnd(14)} ${hit.split ?? "-"}  ${hit.text.slice(0, 110)}...`);
    }
  }
  console.log("\n  Do the diseases above look right for each sentence? If most do, the search works.");
}

// For patients the search has never seen: search their reports in the knowledge base
// (train + val only), let the 15 most similar patients vote, compare with the confirmed disease.
async function evaluate(count: number) {
  console.log(`\n4. Report search alone, on up to ${count} test patients`);
  const cases = await prisma.ragCase.findMany({
    where: { source: "DATASET", split: "test", NOT: { radiologyText: null } },
    select: { disease: true, radiologyText: true },

    orderBy: { datasetHadmId: "asc" },
  });
  if (!cases.length) {
    bad('no patient of the "test" split is loaded (a --limit run may not contain any)');
    return;
  }
  const step = Math.max(1, Math.floor(cases.length / count));
  const picked = cases.filter((_, index) => index % step === 0).slice(0, count);

  let top1 = 0;
  let top2 = 0;
  const right: Record<string, { right: number; total: number }> = {};
  for (const patient of picked) {
    const hits: ChunkHit[] = [];
    for (const chunk of await chunkRadiology(patient.radiologyText!, {})) {
      hits.push(...(await searchChunks(chunk.pageContent, { k: 10, splits: ["train", "val"] })));
    }
    const ranked = Object.entries(diseaseVotes(bestCases(hits, 15)))
      .sort((a, b) => b[1] - a[1])
      .map(([disease]) => disease);
    const stat = (right[patient.disease] ??= { right: 0, total: 0 });
    stat.total += 1;
    if (ranked[0] === patient.disease) {
      top1 += 1;
      stat.right += 1;
    }
    if (ranked.slice(0, 2).includes(patient.disease)) top2 += 1;
  }
  const percent = (n: number) => `${((100 * n) / picked.length).toFixed(1)}%`;
  console.log(`  ${picked.length} patients: right disease first ${percent(top1)}, among the first two ${percent(top2)}`);
  for (const [disease, stat] of Object.entries(right)) console.log(`    ${disease.padEnd(15)} ${stat.right}/${stat.total} right`);
  console.log("  For comparison: a simple word-matching test scored about 67% (first) and 88% (first two) on all 359 test patients.");

}

async function main() {
  const evalAt = process.argv.indexOf("--eval");
  const evalCount = evalAt >= 0 ? Number(process.argv[evalAt + 1]) : 0;
  if (evalAt >= 0 && !(evalCount > 0)) {
    console.error("Usage: npm run rag:check [-- --eval 100]");
    process.exit(1);
  }

  await checkOllama();
  await checkDatabase();
  if (problems === 0) {
    await demoSearches();
    if (evalCount > 0) await evaluate(evalCount);
  } else {
    console.log("\nFix the problems above first, then run this again.");
  }
  console.log(problems === 0 ? "\nAll good." : `\n${problems} problem(s) found.`);
  if (problems > 0) process.exitCode = 1;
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