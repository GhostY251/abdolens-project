// The model's ANSWER: what shape we ask for, and how we check and tidy it before saving.
//
// A small 4B model sometimes writes "Acute cholecystitis" instead of CHOLECYSTITIS, gives
// percentages (62) instead of shares (0.62), forgets a disease or lands on a total of 0.97.
// None of that should throw away an otherwise good answer, so repairAnswer() fixes exactly
// those things, then the strict check of the doctor module (aiAnswerSchema) has the last word.
// Anything that is not even JSON is a real failure (the chain retries once).
import { Disease } from "../../../generated/prisma/enums.js";
import { DISEASE_ORDER } from "../doctor/doctor.catalog.js";
import { AI_SOURCES, aiAnswerSchema, type AiAnswer } from "../doctor/doctor.ai.js";
import type { Votes } from "./retriever.js";

// JSON Schema handed to Ollama ("format"): Ollama then forces the model's output into this
// shape token by token, which makes a small model far more reliable.
export const ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    differentials: {
      type: "array",
      items: {
        type: "object",
        properties: {
          disease: { type: "string", enum: DISEASE_ORDER },
          probability: { type: "number" },
          reason: { type: "string" },
        },
        required: ["disease", "probability", "reason"],
      },
    },
    supports: {
      type: "array",
      items: {
        type: "object",
        properties: { source: { type: "string", enum: [...AI_SOURCES] }, text: { type: "string" } },
        required: ["source", "text"],
      },
    },
    against: {
      type: "array",
      items: {
        type: "object",
        properties: { source: { type: "string", enum: [...AI_SOURCES] }, text: { type: "string" } },
        required: ["source", "text"],
      },
    },
    nextTests: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["differentials", "supports", "against", "nextTests", "summary"],
} as const;

export class AnswerError extends Error {}

// Finds the JSON object inside the model's text (it sometimes adds words around it).
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new AnswerError("The model did not answer with JSON.");
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new AnswerError("The model's JSON could not be read.");
  }
}

function toDisease(value: unknown): Disease | null {
  const text = String(value ?? "").toUpperCase();
  for (const disease of DISEASE_ORDER) if (disease !== "OTHER" && text.includes(disease)) return disease;
  if (text.includes("GALLBLADDER") || text.includes("BILIARY")) return "CHOLECYSTITIS";
  if (text.includes("PANCREA")) return "PANCREATITIS";
  if (text.includes("APPEND")) return "APPENDICITIS";
  if (text.includes("DIVERTIC")) return "DIVERTICULITIS";
  if (text.includes("OTHER")) return "OTHER";
  return null;
}

// Words that mean treatment, not a test. The AI must never suggest treatment.
const TREATMENT = /\b(antibiotic|ceftriaxone|metronidazole|piperacillin|morphine|analgesi|opioid|surgery|surgical|operat|laparoscop|appendectomy|cholecystectomy|colectomy|drain(age)?|admit|discharge|iv fluids?|fluid resuscitation|\d+\s?mg|dose|administer|prescri|npo|nil by mouth)\b/i;

const clip = (text: unknown, max: number) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function evidenceList(value: unknown): { source: (typeof AI_SOURCES)[number]; text: string }[] {
  if (!Array.isArray(value)) return [];
  const out: { source: (typeof AI_SOURCES)[number]; text: string }[] = [];
  for (const item of value) {
    const source = String((item as { source?: unknown })?.source ?? "").toUpperCase();
    const text = clip((item as { text?: unknown })?.text ?? item, 400);
    if (!text) continue;
    out.push({ source: (AI_SOURCES as readonly string[]).includes(source) ? (source as (typeof AI_SOURCES)[number]) : "EXAM", text });
  }
  return out.slice(0, 8);
}

// Turns whatever JSON the model wrote into a valid answer, or throws AnswerError.
export function repairAnswer(raw: unknown): AiAnswer {
  if (!raw || typeof raw !== "object") throw new AnswerError("The model's answer is empty.");
  const body = raw as Record<string, unknown>;
  const list = Array.isArray(body.differentials) ? body.differentials : [];

  const probability = new Map<Disease, number>();
  const reason = new Map<Disease, string>();
  for (const entry of list) {
    const disease = toDisease((entry as { disease?: unknown })?.disease);
    let value = Number((entry as { probability?: unknown })?.probability);
    if (!disease || !Number.isFinite(value) || value < 0) continue;
    if (value > 1) value = value / 100; // 62 -> 0.62
    probability.set(disease, Math.max(probability.get(disease) ?? 0, value));
    const why = clip((entry as { reason?: unknown })?.reason, 300);
    if (why && !reason.has(disease)) reason.set(disease, why);
  }
  const total = [...probability.values()].reduce((sum, value) => sum + value, 0);
  if (probability.size === 0 || total <= 0) throw new AnswerError("The model gave no usable probabilities.");

  return {
    differentials: DISEASE_ORDER.map((disease) => ({
      disease,
      probability: (probability.get(disease) ?? 0) / total, // forgotten disease = 0, total = exactly 1
      ...(reason.has(disease) ? { reason: reason.get(disease)! } : {}),
    })),
    supports: evidenceList(body.supports),
    against: evidenceList(body.against),
    nextTests: (Array.isArray(body.nextTests) ? body.nextTests : [])
      .map((test) => clip(test, 200))
      .filter((test) => test && !TREATMENT.test(test))
      .slice(0, 6),
    summary: clip(body.summary, 600) || undefined,
  };
}

// The model's probabilities mixed with the similar-case vote.
//   weight 0   = the model alone
//   weight 0.5 = half model, half similar patients (default, AI_RETRIEVAL_WEIGHT)
// Why: the 4B model is good at reading the case and explaining, but its numbers are not
// calibrated; the vote of hundreds of confirmed patients is. The reasons stay the model's.
export function blendWithVotes(answer: AiAnswer, votes: Votes, weight: number): AiAnswer {
  if (weight <= 0 || Object.keys(votes).length === 0) return answer;
  const blended = answer.differentials.map((entry) => ({
    ...entry,
    probability: entry.probability * (1 - weight) + (votes[entry.disease] ?? 0) * weight,
  }));
  const total = blended.reduce((sum, entry) => sum + entry.probability, 0);
  return { ...answer, differentials: blended.map((entry) => ({ ...entry, probability: entry.probability / total })) };
}

// Final strict check (the same one saveAiDiagnosis runs), rounded to 3 decimals.
export function finalizeAnswer(answer: AiAnswer): AiAnswer {
  const rounded = answer.differentials.map((entry) => ({ ...entry, probability: Math.round(entry.probability * 1000) / 1000 }));
  // Put the rounding crumbs on the largest share, so the total stays exactly 1.
  const drift = 1 - rounded.reduce((sum, entry) => sum + entry.probability, 0);
  const top = rounded.reduce((best, entry) => (entry.probability > best.probability ? entry : best));
  top.probability = Math.round((top.probability + drift) * 1000) / 1000;
  return aiAnswerSchema.parse({ ...answer, differentials: rounded }) as AiAnswer;
}
