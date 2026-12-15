import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { closeChunkStore } from "./module/ai/rag/vectorStore.js";
import { startAiWorker, stopAiWorker } from "./module/ai/worker.js";

const server = app.listen(env.PORT, () => {
  console.log(`AbdoLens API running on http://localhost:${env.PORT}`);
  // The AI answers in the background (AI_WORKER_ENABLED=false in .env turns it off).
  startAiWorker();
});

async function shutdown() {
  stopAiWorker();
  server.close(async () => {
    await closeChunkStore();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
