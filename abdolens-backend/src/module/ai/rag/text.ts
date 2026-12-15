// Small text helpers for the AI knowledge base.
// ONE place, used both when the dataset is loaded and when a live patient is searched,
// so both sides are always cleaned in exactly the same way.

// The dataset removed the confirmed disease's own name from the text of the patients who
// have it (e.g. "cholecystitis" is in 0% of the cholecystitis reports, but in 7% of the
// other reports, as in "no cholecystitis"). A real radiologist WILL write the name.
// So these four names are hidden before a text is embedded, on both sides.
// (MedGemma still reads the real text. Only the similarity search ignores these words.)
const DISEASE_WORDS = /\b(cholecystitis|pancreatitis|appendicitis|diverticulitis)\b/gi;

// The dataset blanks personal details as "___". Remove them, and collapse spaces and new lines.
export function cleanReport(text: string): string {
  return text
    .replace(/_{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function maskDiseaseWords(text: string): string {
  return text.replace(DISEASE_WORDS, "[dx]");
}

// A visit can have several reports. In the dataset they are glued together with " || ".
// Tiny leftovers (under 30 characters) are not worth keeping.
export function splitReports(radiologyText: string): string[] {
  return radiologyText
    .split(/\s\|\|\s/)
    .map(cleanReport)
    .filter((report) => report.length >= 30);
}


// What really goes into the embedding model.
export function prepareForEmbedding(text: string): string {
  return maskDiseaseWords(cleanReport(text));
}