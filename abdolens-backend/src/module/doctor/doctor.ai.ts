// The AI answers the doctor reviews.
//  - saveAiDiagnosis / saveAiFailure: used by the server's AI worker (and by the
//    dev-only demo script). NO HTTP route writes AI answers.
//  - buildAiView: what the doctor screen shows (latest finished answer + state).
//  - latestDataTimes: when new patient data last arrived, to warn "this AI answer
//    is older than the data".
import { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client.js";
import { Disease, type AiStage } from "../../../generated/prisma/enums.js";
import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import { DISEASE_ORDER, diseaseLabel } from "./doctor.catalog.js";

type Db = Prisma.TransactionClient | typeof prisma;

export const AI_SOURCES = ["HISTORY", "EXAM", "LAB", "RADIOLOGY"] as const;

const evidence = z.object({
  source: z.enum(AI_SOURCES),
  title: z.string().trim().max(120).optional(),
  text: z.string().trim().min(1).max(400),
});

// What the AI must hand over. One entry per disease, probabilities add up to 1.
export const aiAnswerSchema = z
  .object({
    differentials: z
      .array(
        z.object({
          disease: z.enum(Disease),
          probability: z.number().min(0).max(1),
          reason: z.string().trim().max(300).optional(),

        }),
      )
      .length(DISEASE_ORDER.length),
    supports: z.array(evidence).max(8).default([]),
    against: z.array(evidence).max(8).default([]),
    nextTests: z.array(z.string().trim().min(1).max(200)).max(6).default([]), // tests only, never treatment
    summary: z.string().trim().max(600).optional(),
  })
  .superRefine((answer, ctx) => {
    const seen = new Set(answer.differentials.map((entry) => entry.disease));
    if (seen.size !== DISEASE_ORDER.length) {
      ctx.addIssue({ code: "custom", path: ["differentials"], message: "Every disease must appear exactly once." });
    }
    const total = answer.differentials.reduce((sum, entry) => sum + entry.probability, 0);
    if (Math.abs(total - 1) > 0.01) {
      ctx.addIssue({ code: "custom", path: ["differentials"], message: "The probabilities must add up to 1." });
    }
  });
export type AiAnswer = z.input<typeof aiAnswerSchema>;

export type StoredDifferential = { disease: Disease; probability: number; reason?: string };
export type StoredRetrieval = {
  votes?: Partial<Record<Disease, number>>;
  usedNumbers?: boolean;
  usedReports?: boolean;
  cards?: { caseId: string; hadmId: string | null; disease: Disease; similarity: number; via: string; contrast: boolean; summary: string; reportSnippet: string | null }[];
};
export type StoredEvidence = { source: (typeof AI_SOURCES)[number]; title?: string; text: string };

// Saves one finished AI answer. Never changes an older FINISHED answer.
// pendingId = the PENDING row the worker opened when it started ("AI is working..."):
// that row is filled in instead of adding a new one.
export async function saveAiDiagnosis(input: {
  admissionId: string;
  stage: AiStage;
  answer: unknown;
  aiModel: string;
  retrieval?: unknown;
  pendingId?: string;
}) {
  const answer = aiAnswerSchema.parse(input.answer);
  const admission = await prisma.admission.findUnique({ where: { id: input.admissionId } });
  if (!admission) throw new HttpError(404, "Admission not found.");
  if (admission.closeAt) throw new HttpError(409, "This visit is closed. No new AI answer can be added.");

  // Best first; equal probabilities keep the order of the disease list.
  const differentials = [...answer.differentials].sort(
    (a, b) => b.probability - a.probability || DISEASE_ORDER.indexOf(a.disease) - DISEASE_ORDER.indexOf(b.disease),
  );
  const data = {
    stage: input.stage,
    status: "DONE" as const,
    differentials: differentials as unknown as Prisma.InputJsonValue,
    supports: answer.supports as unknown as Prisma.InputJsonValue,
    against: answer.against as unknown as Prisma.InputJsonValue,
    nextTests: answer.nextTests as unknown as Prisma.InputJsonValue,
    summary: answer.summary ?? null,
    aiModel: input.aiModel,
    ...(input.retrieval !== undefined ? { retrieval: input.retrieval as Prisma.InputJsonValue } : {}),
  };
  if (input.pendingId) {
    const filled = await prisma.aiDiagnosis.updateMany({ where: { id: input.pendingId, status: "PENDING" }, data });
    if (filled.count === 1) return prisma.aiDiagnosis.findUniqueOrThrow({ where: { id: input.pendingId } });
  }
  return prisma.aiDiagnosis.create({ data: { admissionId: input.admissionId, ...data } });
}

// The AI tried and could not answer.
export async function saveAiFailure(input: { admissionId: string; stage: AiStage; errorNote: string; aiModel: string; pendingId?: string }) {
  const data = { stage: input.stage, status: "FAILED" as const, errorNote: input.errorNote.slice(0, 500), aiModel: input.aiModel };
  if (input.pendingId) {
    const filled = await prisma.aiDiagnosis.updateMany({ where: { id: input.pendingId, status: "PENDING" }, data });
    if (filled.count === 1) return prisma.aiDiagnosis.findUniqueOrThrow({ where: { id: input.pendingId } });
  }
  return prisma.aiDiagnosis.create({ data: { admissionId: input.admissionId, ...data } });
}

// ---------------------------------------------------------------- reading

export type AiRow = {
  id: string;
  stage: AiStage;
  status: "PENDING" | "DONE" | "FAILED";
  createdAt: Date;
  aiModel?: string | null;

  summary?: string | null;
  differentials?: unknown;
  supports?: unknown;
  against?: unknown;
  nextTests?: unknown;
  retrieval?: unknown;
  errorNote?: string | null;
};

// Rows must be newest first.
export function aiState(rows: AiRow[], latestDataAt: Date | null) {
  const newest = rows[0] ?? null;
  const done = rows.find((row) => row.status === "DONE") ?? null;
  const state = !newest ? "NONE" : newest.status === "PENDING" ? "RUNNING" : newest.status === "FAILED" ? "FAILED" : "READY";
  // New data (exam, lab value, signed radiology report) arrived after the answer was written.
  const outdated = !!done && !!latestDataAt && latestDataAt.getTime() > done.createdAt.getTime();
  return { state, done, outdated, readyForReview: !!done && done.stage === "FINAL" && !outdated } as const;
}

export function buildAiView(rows: AiRow[], latestDataAt: Date | null) {
  const { state, done, outdated, readyForReview } = aiState(rows, latestDataAt);
  const differentials = ((done?.differentials as StoredDifferential[] | null | undefined) ?? []).map((entry, index) => ({
    rank: index + 1,
    disease: entry.disease,
    label: diseaseLabel(entry.disease),
    probability: entry.probability, // 0 to 1
    reason: entry.reason ?? null,
  }));
  const newest = rows[0] ?? null;
  const retrieval = (done?.retrieval ?? null) as StoredRetrieval | null;
  return {
    state, // NONE | RUNNING | READY | FAILED
    outdated, // new data arrived after this answer
    readyForReview,
    runningStage: newest?.status === "PENDING" ? newest.stage : null,
    error: newest?.status === "FAILED" ? (newest.errorNote ?? "The AI could not answer.") : null,
    current: done
      ? {

          id: done.id,
          stage: done.stage,
          createdAt: done.createdAt,
          aiModel: done.aiModel ?? null,
          summary: done.summary ?? null,
          differentials,
          supports: (done.supports as StoredEvidence[] | null) ?? [],
          against: (done.against as StoredEvidence[] | null) ?? [],
          nextTests: (done.nextTests as string[] | null) ?? [],
          // What the similar-patient search found: its vote and the cases the model read.
          similar: retrieval
            ? {
                votes: DISEASE_ORDER.filter((disease) => (retrieval.votes?.[disease] ?? 0) > 0)
                  .map((disease) => ({ disease, label: diseaseLabel(disease), share: retrieval.votes![disease]! }))
                  .sort((a, b) => b.share - a.share),
                usedNumbers: !!retrieval.usedNumbers,
                usedReports: !!retrieval.usedReports,
                cases: (retrieval.cards ?? []).map((card) => ({ ...card, label: diseaseLabel(card.disease) })),
              }
            : null,
        }
      : null,
  };
}

// When did patient data last change, per visit? (exam saved, lab value entered,
// radiology report signed.) One small query each, for any number of visits.
export async function latestDataTimes(db: Db, admissionIds: string[]): Promise<Map<string, Date>> {
  const latest = new Map<string, Date>();
  if (admissionIds.length === 0) return latest;
  const note = (id: string, at: Date | null) => {
    if (at && (!latest.has(id) || at.getTime() > latest.get(id)!.getTime())) latest.set(id, at);
  };
  const [physical, labs, reports] = await Promise.all([
    db.physicalRecord.groupBy({ by: ["admissionId"], where: { admissionId: { in: admissionIds } }, _max: { signedAt: true } }),
    db.labReading.groupBy({ by: ["admissionId"], where: { admissionId: { in: admissionIds }, voidedAt: null }, _max: { enteredAt: true } }),
    db.radiologyReport.groupBy({
      by: ["admissionId"],
      where: { admissionId: { in: admissionIds }, status: "SIGNED", voidedAt: null },
      _max: { signedAt: true },
    }),
  ]);
  for (const row of physical) note(row.admissionId, row._max.signedAt);

  for (const row of labs) note(row.admissionId, row._max.enteredAt);
  for (const row of reports) note(row.admissionId, row._max.signedAt);
  return latest;
}