// THE AI WORKER: runs inside the server and answers on its own, one patient at a time.
//
// No queue system (Redis, BullMQ...) is needed: the database already knows what to do.
// Every few seconds the worker asks: "which OPEN visit has data the AI has not answered yet?"
//   - the nurse saved (or corrected) the exam          -> stage PHYSICAL
//   - the lab pressed "done"                           -> stage LAB
//   - radiology finished, or the lab finished and
//     nobody asked for radiology                       -> stage FINAL
//   - new data arrived after the last answer           -> answer again (same stage)
//   - the doctor pressed "Run AI again"                -> a PENDING row is waiting
// The most urgent visit goes first (then the one that arrived first). The RTX 3050 runs one
// MedGemma answer at a time anyway, so one job at a time is the right speed.
//
// The AI never blocks anybody: the nurse, lab, radiology and doctor all work without it, and a
// failed answer is saved as FAILED (the doctor sees "AI could not answer" and decides alone).
import type { AiStage } from "../../../generated/prisma/enums.js";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { latestDataTimes, saveAiDiagnosis, saveAiFailure } from "../doctor/doctor.ai.js";
import { diagnose } from "./chain.js";
import { loadAdmissionSnapshot, stageOf, stageRank } from "./patient.js";

const STUCK_AFTER_MS = 15 * 60_000; // a PENDING row older than this was interrupted (server stopped)

type Job = { admissionId: string; stage: AiStage; pendingId?: string };

// Which open visit needs an answer now? null = nothing to do.
export async function findNextJob(): Promise<Job | null> {
  // 1. A PENDING row nobody is working on = the doctor asked for a new run.
  const asked = await prisma.aiDiagnosis.findFirst({
    where: { status: "PENDING", admission: { closeAt: null } },
    orderBy: { createdAt: "asc" },
    include: { admission: { select: { labStatus: true, radiologyStatus: true } } },
  });
  if (asked && !running.has(asked.id)) {
    return { admissionId: asked.admissionId, stage: stageOf(asked.admission), pendingId: asked.id };
  }

  // 2. Open visits with an exam, most urgent first.
  const open = await prisma.admission.findMany({
    where: { closeAt: null, physicalRecords: { some: {} } },
    orderBy: [{ urgency: "desc" }, { arrivedAt: "asc" }],
    select: {
      id: true,
      labStatus: true,
      radiologyStatus: true,
      aiDiagnoses: { orderBy: { createdAt: "desc" }, take: 1, select: { stage: true, status: true, createdAt: true } },
    },
  });
  if (open.length === 0) return null;
  const dataAt = await latestDataTimes(prisma, open.map((admission) => admission.id));

  for (const admission of open) {
    const stage = stageOf(admission);
    const last = admission.aiDiagnoses[0];
    if (!last) return { admissionId: admission.id, stage };
    if (last.status === "PENDING") continue; // being worked on
    const newData = (dataAt.get(admission.id)?.getTime() ?? 0) > last.createdAt.getTime();
    const newStage = stageRank(stage) > stageRank(last.stage);
    // A FAILED answer is not retried in a loop: only new data, a new stage or the doctor's
    // "Run AI again" button starts another try.
    if (newData || newStage) return { admissionId: admission.id, stage };
  }
  return null;
}

const running = new Set<string>();

// Runs ONE job from start to end. Exported for scripts/ai-run.ts.
export async function runJob(job: Job): Promise<"DONE" | "FAILED" | "SKIPPED"> {
  // The PENDING row is what makes the doctor's screen say "AI is working...".
  const pending = job.pendingId
    ? await prisma.aiDiagnosis.update({ where: { id: job.pendingId }, data: { stage: job.stage } })
    : await prisma.aiDiagnosis.create({ data: { admissionId: job.admissionId, stage: job.stage, status: "PENDING" } });
  running.add(pending.id);
  const started = Date.now();
  try {
    const patient = await loadAdmissionSnapshot(job.admissionId);
    if (!patient) {
      await prisma.aiDiagnosis.delete({ where: { id: pending.id } });
      return "SKIPPED";
    }
    const result = await diagnose(patient, { mode: "rag" });
    await saveAiDiagnosis({
      admissionId: job.admissionId,
      stage: patient.stage,
      answer: result.answer,
      aiModel: result.aiModel,
      retrieval: result.retrieval
        ? {
            votes: result.retrieval.votes,
            numericVotes: result.retrieval.numericVotes,
            textVotes: result.retrieval.textVotes,
            usedNumbers: result.retrieval.usedNumbers,
            usedReports: result.retrieval.usedReports,
            cards: result.retrieval.cards,
            modelOnly: result.modelAnswer.differentials,
            weight: env.AI_RETRIEVAL_WEIGHT,
            seconds: Math.round((Date.now() - started) / 100) / 10,
          }
        : undefined,
      pendingId: pending.id,
    });
    const top = result.answer.differentials.reduce((best, entry) => (entry.probability > best.probability ? entry : best));
    console.log(`[ai] ${job.admissionId.slice(0, 8)} ${patient.stage}: ${top.disease} ${Math.round(top.probability * 100)}% in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    return "DONE";
  } catch (error) {
    const message = (error as Error).message ?? String(error);
    // The doctor sees this note: keep it to one readable sentence (the full error stays in the server log).
    const note = /fetch failed|ECONNREFUSED/i.test(message)
      ? `Ollama is not reachable at ${env.OLLAMA_BASE_URL}. Start Ollama and press "Run AI again".`
      : /Unknown argument|Unknown field|does not exist in the current database|column .* does not exist/i.test(message)
        ? 'The database or its Prisma client is out of date. Stop the server, run "npx prisma migrate dev", start it again, then press "Run AI again".'
        : /model .*not found|try pulling/i.test(message)
          ? `A model is missing in Ollama. Run "ollama pull ${env.EMBED_MODEL}" and check that "${env.OLLAMA_MODEL}" is installed.`
          : message.split("\n").map((line) => line.trim()).filter(Boolean).slice(-1)[0]?.slice(0, 300) ?? "Unknown error.";
    console.error(`[ai] ${job.admissionId.slice(0, 8)} failed: ${message}`);
    // The visit may have been closed meanwhile: then there is nothing to save.
    await saveAiFailure({ admissionId: job.admissionId, stage: job.stage, errorNote: note, aiModel: env.OLLAMA_MODEL, pendingId: pending.id }).catch(() => undefined);
    return "FAILED";
  } finally {
    running.delete(pending.id);
  }
}

let timer: NodeJS.Timeout | undefined;
let busy = false;
let stopped = false;

async function tick() {
  if (busy || stopped) return;
  busy = true;
  try {
    // Leave closed visits alone; a PENDING row left by a stopped server becomes FAILED.
    await prisma.aiDiagnosis.updateMany({
      where: { status: "PENDING", createdAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) } },
      data: { status: "FAILED", errorNote: "The AI run was interrupted (the server stopped). Press \"Run AI again\"." },
    });
    // Do jobs back to back while there are any, then wait for the next tick.
    for (let job = await findNextJob(); job && !stopped; job = await findNextJob()) {
      await runJob(job);
    }
  } catch (error) {
    console.error("[ai] worker error:", (error as Error).message);
  } finally {
    busy = false;
  }
}

export function startAiWorker() {
  if (!env.AI_WORKER_ENABLED || timer) return;
  console.log(`[ai] worker on: model ${env.OLLAMA_MODEL} at ${env.OLLAMA_BASE_URL}, checking every ${env.AI_POLL_SECONDS}s`);
  // Interrupted runs from the last time the server stopped: mark them at once.
  void prisma.aiDiagnosis
    .updateMany({ where: { status: "PENDING" }, data: { status: "FAILED", errorNote: "The AI run was interrupted (the server restarted). Press \"Run AI again\"." } })
    .then(() => tick());
  timer = setInterval(() => void tick(), env.AI_POLL_SECONDS * 1000);
}

export function stopAiWorker() {
  stopped = true;
  if (timer) clearInterval(timer);
  timer = undefined;
}
