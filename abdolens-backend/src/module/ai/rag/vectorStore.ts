import { PGVectorStore } from "@langchain/pgvector";
import pg from "pg";
import { env } from "../../../config/env.js";
import { ReportEmbeddings } from "./embeddings.js";

// VECTOR STORE = the database table that keeps every chunk of text next to its embedding,
// and can answer "which chunks are closest to this one?". Here: Postgres + pgvector.
//
// LangChain's PGVectorStore reads and writes the table `rag_chunks` directly with SQL
// (columns: id, content, metadata, vector). The table itself is created by the Prisma
// migration, NOT by LangChain (skipInitializationCheck), so Prisma stays the only owner
// of the database structure.
let pool: pg.Pool | undefined;
let store: PGVectorStore | undefined;

export function getChunkStore(): PGVectorStore {
  if (!store) {
    pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 4 });
    store = new PGVectorStore(new ReportEmbeddings(), {
      pool,
      tableName: "rag_chunks",
      columns: {
        idColumnName: "id",
        contentColumnName: "content",
        metadataColumnName: "metadata",
        vectorColumnName: "vector",
      },
      distanceStrategy: "cosine",
      scoreNormalization: "similarity", // the score is a similarity: 1 = identical, higher = closer
      skipInitializationCheck: true,
    });
  }
  return store;
}

export async function closeChunkStore(): Promise<void> {
  await pool?.end();
  pool = undefined;
  store = undefined;
}