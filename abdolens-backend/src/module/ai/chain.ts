// STEP 2 of the AI: the LangChain chain that writes the diagnosis.
//
//   ChatPromptTemplate  ->  ChatOllama (MedGemma)  ->  StringOutputParser  ->  our check
//        (fill in the          (the local model         (keep only the          (repairAnswer +
//         blanks)               answers, as JSON)         text)                  aiAnswerSchema)
//
// LangChain pieces used here, and what each one does:
//   - ChatPromptTemplate: a prompt with {blanks}. .invoke({blanks}) gives the chat messages.
//   - ChatOllama: the chat model, talking to Ollama on this machine. `format` = a JSON schema,
//     so Ollama forces the output into our shape.
//   - StringOutputParser: takes the model's message and keeps only its text.
//   - .pipe(): connects them: the output of one step is the input of the next. The result is a
//     "Runnable" chain you start with .invoke().
//   - RunnableLambda: turns our own function (the JSON check) into a step of the chain.
//
// Three modes (the course compares them, see scripts/ai-eval.ts):
//   simple     = the patient only, one plain question                          (config 1)
//   structured = the patient + a checklist of what separates the 4 diseases     (config 2)
//   rag        = structured + the similar confirmed cases and their vote        (config 3)
import { StringOutputParser } from "@langchain/core/output_parsers";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { RunnableLambda } from "@langchain/core/runnables";
import { ChatOllama } from "@langchain/ollama";
import { env } from "../../config/env.js";
import type { AiAnswer } from "../doctor/doctor.ai.js";
import { ANSWER_JSON_SCHEMA, AnswerError, blendWithVotes, extractJson, finalizeAnswer, repairAnswer } from "./answer.js";
import { describePatient, type PatientSnapshot } from "./patient.js";
import { retrieve, votesLine, type Retrieval, type RetrieveOptions } from "./retriever.js";

export type AiMode = "simple" | "structured" | "rag";

// ---------------------------------------------------------------- the prompt

const SYSTEM = `You are a clinical decision-support assistant in an emergency department.
You help a doctor with patients who have acute abdominal pain. The doctor decides; you only rank possibilities.

Rank exactly these five options: CHOLECYSTITIS, PANCREATITIS, APPENDICITIS, DIVERTICULITIS, OTHER.
- Give each one a probability between 0 and 1. The five probabilities must add up to 1.
- "reason" = one short sentence based on THIS patient's data.
- "supports" and "against" = short facts from the patient's data for and against your top answer.
  "source" is where the fact comes from: HISTORY, EXAM, LAB or RADIOLOGY.
- "nextTests" = at most 3 diagnostic tests or imaging exams that would help decide. Tests only:
  never drugs, doses, procedures, surgery or any treatment.
- "summary" = two sentences for the doctor.
- Use only facts that are in the data. If data is missing, say so; do not invent values.
Answer with JSON only.`;

const CHECKLIST = `What usually separates the four diseases (use it as a checklist, it is not a rule):
- CHOLECYSTITIS: right upper quadrant pain, Murphy's sign, fever; raised WBC, ALP or bilirubin may be raised; imaging: gallbladder wall thickening, gallstones, pericholecystic fluid.
- PANCREATITIS: epigastric pain going to the back, vomiting; lipase above 3 times normal; imaging: swollen pancreas, peripancreatic fat stranding or fluid.
- APPENDICITIS: pain moving to the right lower quadrant, loss of appetite, younger patients; raised WBC and CRP; imaging: dilated appendix (over 6 mm), periappendiceal stranding, appendicolith.
- DIVERTICULITIS: left lower quadrant pain, older patients, change in bowel habit; raised WBC and CRP; imaging: colonic diverticula with wall thickening and pericolonic stranding.
- OTHER: when the data fits none of these well.
Check each disease against the patient before you rank them.`;

const simplePrompt = ChatPromptTemplate.fromMessages([
  ["system", SYSTEM],
  ["human", "PATIENT (data available: {stageText})\n{patient}\n\nRank the five options for this patient."],
]);

const structuredPrompt = ChatPromptTemplate.fromMessages([
  ["system", SYSTEM],
  ["human", "PATIENT (data available: {stageText})\n{patient}\n\n{checklist}\n\nRank the five options for this patient."],
]);

const ragPrompt = ChatPromptTemplate.fromMessages([
  ["system", SYSTEM],
  [
    "human",
    `PATIENT (data available: {stageText})
{patient}

SIMILAR CONFIRMED CASES (real past patients whose diagnosis is known; they were found because their numbers or their radiology reports look like this patient's)
{cases}
Similar-case vote: {votes}

{checklist}

The similar cases are a strong hint, not the answer: if THIS patient's own data clearly points elsewhere, follow the patient.
Rank the five options for this patient.`,
  ],
]);

const STAGE_TEXT = {
  PHYSICAL: "nurse's exam only, no labs, no imaging yet",
  LAB: "nurse's exam and labs, no imaging yet",
  FINAL: "nurse's exam, labs and imaging (or imaging was not needed)",
} as const;

function caseCards(retrieval: Retrieval): string {
  if (retrieval.cards.length === 0) return "(none found)";
  return retrieval.cards
    .map((card, index) => {
      const lines = [`Case ${index + 1}: confirmed ${card.disease}${card.contrast ? " (added for contrast)" : ""}, similarity ${card.similarity.toFixed(2)}`];
      if (card.summary) lines.push(`  ${card.summary}`);
      if (card.reportSnippet) lines.push(`  Report: ${card.reportSnippet}`);
      return lines.join("\n");
    })
    .join("\n");
}

// ---------------------------------------------------------------- the model

let model: ChatOllama | undefined;
function getModel(): ChatOllama {
  model ??= new ChatOllama({
    model: env.OLLAMA_MODEL,
    baseUrl: env.OLLAMA_BASE_URL,
    temperature: 0, // same input -> same answer (needed for a fair evaluation)
    numCtx: env.AI_NUM_CTX, // how much text the model can read at once (prompt + answer)
    numPredict: 900, // the answer is short; this stops a run-away answer
    keepAlive: "10m",
    format: ANSWER_JSON_SCHEMA, // Ollama "structured outputs"
  });
  return model;
}

// prompt -> model -> text -> checked answer. Built once per mode.
function buildChain(mode: AiMode) {
  const prompt = mode === "simple" ? simplePrompt : mode === "structured" ? structuredPrompt : ragPrompt;
  return prompt
    .pipe(getModel())
    .pipe(new StringOutputParser())
    .pipe(RunnableLambda.from((text: string) => repairAnswer(extractJson(text))));
}

// ---------------------------------------------------------------- one run

export type DiagnoseResult = {
  answer: AiAnswer; // checked, probabilities add up to 1
  modelAnswer: AiAnswer; // what the model said, before mixing with the similar-case vote
  retrieval: Retrieval | null;
  attempts: number;
  aiModel: string;
};

export async function diagnose(
  patient: PatientSnapshot,
  options: { mode?: AiMode; retrieveOptions?: RetrieveOptions; retrievalWeight?: number } = {},
): Promise<DiagnoseResult> {
  const mode = options.mode ?? "rag";
  const retrieval = mode === "rag" ? await retrieve(patient, options.retrieveOptions) : null;

  const blanks = {
    stageText: STAGE_TEXT[patient.stage],
    patient: describePatient(patient),
    checklist: CHECKLIST,
    cases: retrieval ? caseCards(retrieval) : "",
    votes: retrieval ? votesLine(retrieval.votes) : "",
  };

  const chain = buildChain(mode);
  let modelAnswer: AiAnswer | null = null;
  let lastError: unknown;
  let attempts = 0;
  // One retry: a small model sometimes stumbles once and is fine the second time.
  for (attempts = 1; attempts <= 2 && !modelAnswer; attempts += 1) {
    try {
      modelAnswer = await chain.invoke(blanks);
    } catch (error) {
      lastError = error;
      if (!(error instanceof AnswerError)) break; // Ollama down, model missing...: retrying will not help
    }
  }
  if (!modelAnswer) throw lastError instanceof Error ? lastError : new Error(String(lastError));

  const weight = options.retrievalWeight ?? env.AI_RETRIEVAL_WEIGHT;
  const answer = finalizeAnswer(retrieval ? blendWithVotes(modelAnswer, retrieval.votes, weight) : modelAnswer);
  return { answer, modelAnswer, retrieval, attempts: attempts - 1, aiModel: `${env.OLLAMA_MODEL} (${mode})` };
}
