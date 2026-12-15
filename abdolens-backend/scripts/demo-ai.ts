// DEVELOPMENT ONLY: writes a clearly FAKE AI answer for one visit, so the Doctor
// screen can be tried before the real AI exists. It never looks at the patient.
//
//   npm run demo:ai -- <admissionId> [stage] [TOP_DISEASE] [topPercent]
//   npm run demo:ai -- latest FINAL CHOLECYSTITIS 68
//
//   stage        PHYSICAL | LAB | FINAL        (default FINAL)
//   TOP_DISEASE  CHOLECYSTITIS | PANCREATITIS | APPENDICITIS | DIVERTICULITIS | OTHER   (default CHOLECYSTITIS)
//   topPercent   how sure the fake AI is, 40 to 95   (default 68)
//   "latest"     = the most recent open visit
import "dotenv/config";
import { AiStage, Disease } from "../generated/prisma/enums.js";
import { prisma } from "../src/lib/prisma.js";
import { DISEASE_ORDER, diseaseLabel } from "../src/module/doctor/doctor.catalog.js";
import { saveAiDiagnosis } from "../src/module/doctor/doctor.ai.js";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to write fake AI answers in production.");
  process.exit(1);
}

const REASON: Record<Disease, string> = {
  CHOLECYSTITIS: "Right upper pain with fever and a high inflammation count fits gallbladder inflammation.",
  PANCREATITIS: "Epigastric pain radiating to the back with raised pancreatic enzymes fits pancreatitis.",
  APPENDICITIS: "Pain that settles in the right lower abdomen with fever fits appendicitis.",
  DIVERTICULITIS: "Left lower pain with fever and raised inflammation fits diverticulitis.",
  OTHER: "The picture does not match one of the four diseases clearly.",
};

async function main() {
  const [idArg = "", stageArg = "FINAL", topArg = "CHOLECYSTITIS", percentArg = "68"] = process.argv.slice(2);

  const stage = AiStage[stageArg as keyof typeof AiStage];
  const top = Disease[topArg as keyof typeof Disease];
  const percent = Number(percentArg);
  if (!idArg || !stage || !top || !(percent >= 40 && percent <= 95)) {
    console.error("Usage: npm run demo:ai -- <admissionId|latest> [PHYSICAL|LAB|FINAL] [DISEASE] [40-95]");
    process.exit(1);
  }

  const admissionId =
    idArg === "latest"
      ? (await prisma.admission.findFirst({ where: { closeAt: null }, orderBy: { arrivedAt: "desc" }, select: { id: true } }))?.id
      : idArg;
  if (!admissionId) {
    console.error("There is no open visit.");
    process.exit(1);
  }

  // The rest is shared out between the other diseases in fixed proportions.
  const rest = DISEASE_ORDER.filter((disease) => disease !== top);
  const shares = [0.5, 0.25, 0.15, 0.1];
  const topProbability = percent / 100;
  const differentials = [
    { disease: top, probability: topProbability, reason: REASON[top] },
    ...rest.map((disease, index) => ({
      disease,
      probability: Math.round((1 - topProbability) * shares[index]! * 10000) / 10000,
      reason: REASON[disease],
    })),
  ];
  // Rounding: give what is left to the top answer so the total is exactly 1.
  const total = differentials.reduce((sum, entry) => sum + entry.probability, 0);
  differentials[0]!.probability = Math.round((differentials[0]!.probability + (1 - total)) * 10000) / 10000;

  const row = await saveAiDiagnosis({
    admissionId,
    stage,
    aiModel: "demo-fake",
    answer: {
      differentials,
      supports: [
        { source: "EXAM", text: "DEMO TEXT: examination finding that supports the top answer." },
        { source: "LAB", text: "DEMO TEXT: laboratory value that supports the top answer." },
      ],
      against: [{ source: "LAB", title: "Demo caveat", text: "DEMO TEXT: one finding that does not fit." }],
      nextTests: ["DEMO TEXT: a test the doctor may consider"],
      summary: "DEMO DATA: this is not a real AI answer.",
    },
  });
  console.log(`Fake AI answer saved: ${diseaseLabel(top)} ${percent}% (${stage}) for visit ${admissionId} [${row.id}]`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());