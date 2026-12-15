import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("12h"),
  // The 5 Angular apps (gateway 4200, nurse 4201, doctor 4202, lab 4203, radiologist 4204).
  // In development every http://localhost:<port> is allowed anyway (see app.ts).
  CORS_ORIGIN: z.string().default("http://localhost:4200,http://localhost:4201,http://localhost:4202,http://localhost:4203,http://localhost:4204"),
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(1).default(10),
  SESSION_ABANDONED_MINUTES: z.coerce.number().int().min(0).default(30),
    // The hospital's clock. Used to decide which DAY a visit belongs to when the
  // doctor's history page groups visits by year / month / day.
  HOSPITAL_TIME_ZONE: z
    .string()
    .default("Africa/Tunis")
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, "HOSPITAL_TIME_ZONE must be a real time zone name, e.g. Africa/Tunis"),
      // --- Local AI (Ollama runs on your own machine, nothing leaves it) ---
  OLLAMA_BASE_URL: z.string().url().default("http://localhost:11434"),
  // The model that writes the diagnosis answer (used in the next step).
  OLLAMA_MODEL: z.string().min(1).default("dcarrascosa/medgemma-1.5-4b-it:Q4_K_M"),
  // The model that turns report text into numbers, so similar reports can be found.
  // Install once with:  ollama pull embeddinggemma
  EMBED_MODEL: z.string().min(1).default("embeddinggemma"),
  // How many numbers one embedding has. Must match the vector(768) column of rag_chunks.
  EMBED_DIM: z.coerce.number().int().positive().default(768),
  // EmbeddingGemma wants this short label in front of every text. Another embedding model
  // may want a different one (or none): change it here, and re-run rag:ingest --reset.
  EMBED_PREFIX: z.string().default("task: sentence similarity | query:"),
  // --- The live AI (step 2) ---
  // true = the server runs the AI worker: it answers on its own after the nurse saves, after the
  // lab is done and after radiology is done. false = no AI runs (the doctor works without it).
  AI_WORKER_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  // How often the worker looks for work, in seconds.
  AI_POLL_SECONDS: z.coerce.number().int().min(2).default(5),
  // How much text MedGemma reads at once (prompt + answer). 8192 fits a 4 GB GPU with the Q4 model.
  AI_NUM_CTX: z.coerce.number().int().min(2048).default(8192),
  // 0 = the model's own probabilities, 1 = only the similar-case vote. 0.5 = half and half.
  AI_RETRIEVAL_WEIGHT: z.coerce.number().min(0).max(1).default(0.5),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  console.error("Check your .env file (copy .env.example if you do not have one).");
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === "production" && env.JWT_SECRET.includes("replace-me")) {
  console.error("JWT_SECRET is still the example value. Generate a real one.");
  process.exit(1);
}