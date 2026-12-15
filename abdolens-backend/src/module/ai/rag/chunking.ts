import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { splitReports } from "./text.js";

// CHUNKING = cutting a long text into smaller pieces, so each piece can get its own embedding.
// LangChain's "recursive" splitter tries to cut at the nicest place it can find:
// first at a section title, then at the end of a sentence, then at a space.
// The dataset's radiology reports are short (half of them are under 760 characters),
// so most reports stay in ONE piece. Only the ones above 1500 characters (about 30%) are cut.
const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1500, // a piece is at most this many characters
  chunkOverlap: 150, // neighbouring pieces share a few words, so a sentence is never lost at a cut
  separators: ["FINDINGS:", "COMPARISON:", "TECHNIQUE:", ". ", " ", ""],
  keepSeparator: true, // keep "FINDINGS:" at the start of its piece
});

// Turns the radiology text of ONE visit into LangChain Documents.
// A Document = the text (pageContent) + a small label card (metadata) that travels with it
// into the database, so a search hit can be traced back to its patient case.
export async function chunkRadiology(radiologyText: string, labels: Record<string, unknown>): Promise<Document[]> {
  const documents: Document[] = [];
  for (const [reportIndex, report] of splitReports(radiologyText).entries()) {
    const pieces = await splitter.splitText(report);
    for (const [chunkIndex, piece] of pieces.entries()) {
      const text = piece.trim();
      if (text.length < 30) continue;
      documents.push(new Document({ pageContent: text, metadata: { ...labels, kind: "RADIOLOGY", reportIndex, chunkIndex } }));
    }
  }
  return documents;
}