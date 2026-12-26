# AbdoLens

A web app that helps diagnose abdominal emergencies. It focuses on **pancreatitis** and **cholecystitis**, and also covers **appendicitis** and **diverticulitis**.

Course project: "IA pour ingénieur". The AI only helps: **the doctor makes the final decision.**

## How it works

| Role | What they do |
|---|---|
| Nurse | Records the patient and the physical exam |
| Lab | Enters blood test results |
| Radiology | Writes and signs imaging reports |
| Doctor | Reviews the case and decides the diagnosis |

Everyone logs in with a Staff ID and password. Every action is saved with who did it and when.

## Tech

Express 5, TypeScript, Prisma 7, PostgreSQL with pgvector (Docker), LangChain, Ollama (MedGemma 1.5 4B and EmbeddingGemma).

## Setup

You need Node.js 20.19+, Docker and Ollama.

```bash
npm install
cp .env.example .env    # set JWT_SECRET (32 characters or more)
npm run db:up
npm run db:migrate
npm run db:generate
npx prisma db execute --file prisma/manual/001_patient_mrn_seq.sql
npm run db:seed
npm run dev             # http://localhost:4000
```

After `npm run db:reset`, run the last three commands before `npm run dev` again.

## Demo accounts

Default password: `Abdolens#2026` (change it with `SEED_PASSWORD` in `.env`).

| Staff ID | Role |
|---|---|
| N-1001 | Nurse |
| L-2001 | Lab |
| R-3001 | Radiology |
| D-4001, D-4002 | Doctor |

## AI knowledge base (RAG)

The app finds similar past cases from a dataset of about 2,400 patients. Lab values and vitals are compared as numbers. Radiology reports are compared with embeddings. This is not model training.

```bash
ollama pull dcarrascosa/medgemma-1.5-4b-it:Q4_K_M
ollama pull embeddinggemma
npm run rag:ingest -- path/to/cdm_final_modeling_table.csv
npm run rag:check -- --eval 100
```

The database migration for RAG must start with `CREATE EXTENSION IF NOT EXISTS vector;`.

Do **not** commit the dataset files to Git. Medical datasets have usage rules.

## Status

- Done: login, nurse, lab, radiology and doctor APIs
- Done: loading the knowledge base and searching radiology reports
- In progress: the live AI diagnosis
- Frontend: built separately from Google Stitch designs

## Tests

With the server running: `npm run smoke`, `npm run smoke:nurse`, `npm run smoke:patients`.
