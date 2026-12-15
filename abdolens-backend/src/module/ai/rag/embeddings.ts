import { Embeddings, type EmbeddingsParams } from "@langchain/core/embeddings";
import { OllamaEmbeddings } from "@langchain/ollama";
import { env } from "../../../config/env.js";
import { prepareForEmbedding } from "./text.js";

// EMBEDDING = turning a text into a list of numbers (768 of them) so that texts with a similar
// meaning get similar numbers. This is how "find reports that read like this one" works.
//
// This is a small LangChain Embeddings class of our own. It wraps LangChain's Ollama embeddings
// and, before EVERY text is embedded (dataset side and patient side alike), it:
//   1. cleans the text and hides the 4 disease names (see text.ts)
//   2. adds the short task label that EmbeddingGemma expects in front of a text
//      ("task: sentence similarity | query: "). If you switch to another embedding model,
//      set EMBED_PREFIX in .env to what that model expects (or to an empty value).
export class ReportEmbeddings extends Embeddings {
  private readonly inner: OllamaEmbeddings;
  private readonly prefix: string;

  constructor(params: EmbeddingsParams = {}) {
    super(params);
    this.inner = new OllamaEmbeddings({
      model: env.EMBED_MODEL,
      baseUrl: env.OLLAMA_BASE_URL,
      truncate: true, // a text longer than the model can read is cut, not refused
      keepAlive: "10m", // keep the model loaded between calls
    });
    const label = env.EMBED_PREFIX.trim();
    this.prefix = label ? `${label} ` : "";
  }

  private prepare(text: string): string {
    return this.prefix + prepareForEmbedding(text);

  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    return this.inner.embedDocuments(texts.map((text) => this.prepare(text)));
  }

  embedQuery(text: string): Promise<number[]> {
    return this.inner.embedQuery(this.prepare(text));
  }
}