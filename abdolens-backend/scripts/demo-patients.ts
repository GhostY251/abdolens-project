// DEMO PATIENTS: fills every queue with realistic patients so each screen (and the AI) can be tried.
//
//   npm run demo:patients            add the demo patients
//   npm run demo:patients -- --clear first DELETE every patient and visit (all of them, not only
//                                    the demo ones), then add the demo patients. Staff accounts,
//                                    bays and the AI knowledge base are kept.
//
// It calls the same service functions the API routes call (signed by the seed's staff accounts),
// so the data is exactly what the screens would have saved. It does not sign anybody in or out.
// Development only: refuses to run when NODE_ENV=production.
//
// What you get (the AI worker answers each visit by itself if the server is running):
//   Karim Mansour    pancreatitis    exam + labs + CT signed      -> doctor queue, AI final
//   Amel Haddad      cholecystitis   exam + labs + US signed      -> doctor queue, AI final, HAS HISTORY (2 old visits)
//   Sara Ben Ali     appendicitis    exam + labs, sent to radiology -> radiology queue
//   Leila Mrad       cholecystitis   exam + labs, radiology draft -> radiology queue (in progress)
//   Youssef Gharbi   appendicitis    exam + 2 lab values          -> lab queue (in progress)
//   Hedi Trabelsi    diverticulitis  exam only                    -> lab queue
//   Mehdi Bouaziz    red flag        exam only, rigid abdomen     -> lab queue, Critical
//   Nour Jaziri      other (gastro)  exam + normal labs, no imaging -> doctor queue, AI final
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { savePhysicalSchema } from "../src/module/nurse/nurse.schemas.js";
import { savePhysical } from "../src/module/nurse/nurse.service.js";
import { assignBay, completeLab, forwardToRadiology, listBays, saveResults } from "../src/module/lab/lab.service.js";
import { createReportSchema } from "../src/module/radiology/radiology.schemas.js";
import { createReport } from "../src/module/radiology/radiology.service.js";
import { decisionSchema } from "../src/module/doctor/doctor.schemas.js";
import { decide, takeCase } from "../src/module/doctor/doctor.service.js";
import { closeChunkStore } from "../src/module/ai/rag/vectorStore.js";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to create demo patients in production.");
  process.exit(1);
}

type Lab = { test: string; value: number };

async function staffId(code: string): Promise<string> {
  const staff = await prisma.staff.findUnique({ where: { staffCode: code } });
  if (!staff) {
    console.error(`Staff ${code} not found. Run: npm run db:seed`);
    process.exit(1);
  }
  return staff.id;
}

async function clearAll() {
  console.log("--clear: deleting every patient, visit and everything attached to them ...");
  // Children first (foreign keys).
  await prisma.doctorAmendment.deleteMany();
  await prisma.doctorDecision.deleteMany();
  await prisma.doctorEvent.deleteMany();
  await prisma.aiDiagnosis.deleteMany();
  await prisma.radiologyEvent.deleteMany();
  await prisma.radiologyAddendum.deleteMany();
  await prisma.radiologyReport.deleteMany();
  await prisma.labEvent.deleteMany();
  await prisma.labReading.deleteMany();
  await prisma.triageAssessment.deleteMany();
  await prisma.physicalRecord.deleteMany();
  await prisma.admission.deleteMany();
  await prisma.patientAllergy.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.bay.updateMany({ data: { status: "FREE" } });
}

async function main() {
  const NURSE = await staffId("N-1001");
  const LAB = await staffId("L-2001");
  const RADIOLOGY = await staffId("R-3001");
  const DOCTOR2 = await staffId("D-4002");

  if (process.argv.includes("--clear")) await clearAll();

  const bays = (await listBays()).filter((bay) => bay.status === "FREE").map((bay) => bay.id);
  if (bays.length < 6) console.log(`Note: only ${bays.length} free bays; some patients will wait without a bay.`);
  const nextBay = () => bays.shift() ?? null;

  // The nurse's Save. A "possible match" (same name + date of birth) is confirmed at once.
  async function nurse(input: Record<string, unknown>): Promise<string> {
    const body = savePhysicalSchema.parse({ arrivalMode: "WALK_IN", ...input });
    let result = await savePhysical(body, NURSE);
    if (result.status === "possible_match") result = await savePhysical({ ...body, confirmedPatientId: result.candidate.id }, NURSE);
    if (result.status !== "saved") throw new Error("Nurse save failed");
    return result.admissionId;
  }
  const bay = async (admissionId: string) => {
    const id = nextBay();
    if (id) await assignBay(admissionId, id, LAB);
  };
  const labs = (admissionId: string, results: Lab[]) => saveResults(admissionId, results as never, LAB);
  const labsDone = (admissionId: string, results: Lab[]) => completeLab(admissionId, results as never, LAB);
  const report = (admissionId: string, body: Record<string, unknown>) => createReport(admissionId, createReportSchema.parse(body), RADIOLOGY);

  // The script saves every step in the same second. This moves the steps of ONE visit to
  // realistic times after its arrival, so the timeline looks like a real shift:
  //   +0 arrival · +3 nurse exam · +15 placed in a bay · +35.. lab values · +55 lab done
  //   +58 sent to radiology · +80 report started · +100 report signed · +110 case taken · +125 decision
  async function spread(admissionId: string, arrival: Date) {
    const at = (minutes: number) => new Date(arrival.getTime() + minutes * 60_000);
    await prisma.admission.update({ where: { id: admissionId }, data: { arrivedAt: arrival, createdAt: arrival } });
    const records = await prisma.physicalRecord.findMany({ where: { admissionId }, select: { id: true } });
    await prisma.physicalRecord.updateMany({ where: { admissionId }, data: { signedAt: at(3) } });
    await prisma.triageAssessment.updateMany({ where: { physicalRecordId: { in: records.map((r) => r.id) } }, data: { createdAt: at(3) } });
    const readings = await prisma.labReading.findMany({ where: { admissionId }, orderBy: { enteredAt: "asc" } });
    for (const [index, reading] of readings.entries()) {
      await prisma.labReading.update({ where: { id: reading.id }, data: { enteredAt: at(35 + Math.floor(index / 3) * 4) } });
    }
    const labTimes: Record<string, number> = { BAY_ASSIGNED: 15, URGENCY_RAISED: 36, URGENCY_DOWNGRADED: 50, COMPLETED: 55, FORWARDED_TO_RADIOLOGY: 58 };
    for (const event of await prisma.labEvent.findMany({ where: { admissionId } })) {
      await prisma.labEvent.update({ where: { id: event.id }, data: { doneAt: at(labTimes[event.type] ?? 40) } });
    }
    const reports = await prisma.radiologyReport.findMany({ where: { admissionId } });
    for (const report of reports) {
      await prisma.radiologyReport.update({ where: { id: report.id }, data: { createdAt: at(80), ...(report.signedAt ? { signedAt: at(100) } : {}) } });
    }
    const radiologyTimes: Record<string, number> = { REPORT_SIGNED: 100, URGENCY_RAISED: 100, COMPLETED: 101 };
    for (const event of await prisma.radiologyEvent.findMany({ where: { admissionId } })) {
      await prisma.radiologyEvent.update({ where: { id: event.id }, data: { doneAt: at(radiologyTimes[event.type] ?? 90) } });
    }
    const admission = await prisma.admission.findUniqueOrThrow({ where: { id: admissionId } });
    if (admission.attendingId) await prisma.admission.update({ where: { id: admissionId }, data: { attendingAt: at(110) } });
    await prisma.doctorEvent.updateMany({ where: { admissionId }, data: { doneAt: at(110) } });
    if (admission.closeAt) {
      await prisma.admission.update({ where: { id: admissionId }, data: { closeAt: at(125) } });
      await prisma.doctorDecision.updateMany({ where: { admissionId }, data: { decidedAt: at(125) } });
    }
    // AI answers written meanwhile are dropped: the worker answers again with the right times.
    await prisma.aiDiagnosis.deleteMany({ where: { admissionId } });
  }
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  // An OLD, closed visit (for the doctor's History page): created now, then moved back in time.
  async function oldVisit(input: Record<string, unknown>, at: Date, labResults: Lab[], diagnosis: Record<string, unknown>) {
    const admissionId = await nurse(input);
    await labsDone(admissionId, labResults);
    await takeCase(admissionId, false, DOCTOR2);
    await decide(admissionId, decisionSchema.parse({ confirmPendingWork: true, ...diagnosis }), DOCTOR2);
    await spread(admissionId, at);
  }

  const created: [string, string][] = [];

  // ---- Amel Haddad: two OLD visits first (history), then today's visit
  await oldVisit(
    { fullName: "Amel Haddad", dateOfBirth: "1979-05-20", sex: "FEMALE", chiefComplaint: "Cramping pain under the right ribs after a fatty meal", symptoms: ["ABDOMINAL_PAIN", "NAUSEA_VOMITING"], painScore: 6, painLocation: ["RUQ"], heartRate: 84, systolic: 130, diastolic: 82, temperatureC: 36.9, spo2: 98, respiratoryRate: 16,
      allergies: [{ substance: "Iodinated contrast", reaction: "Hives", severity: "MODERATE" }] },
    new Date("2025-03-18T21:40:00Z"),
    [{ test: "WBC", value: 8.9 }, { test: "ALP", value: 120 }, { test: "BILIRUBIN_TOTAL", value: 0.9 }, { test: "LIPASE", value: 40 }],
    { action: "EDIT", finalDisease: "OTHER", otherText: "Biliary colic", note: "Gallstones without inflammation. Discharged, surgical referral." },
  );
  await oldVisit(
    { fullName: "Amel Haddad", dateOfBirth: "1979-05-20", sex: "FEMALE", chiefComplaint: "Diffuse lower abdominal cramps and watery diarrhea for 2 days", symptoms: ["ABDOMINAL_PAIN", "DIARRHEA"], painScore: 4, painLocation: ["DIFFUSE"], heartRate: 92, systolic: 118, diastolic: 76, temperatureC: 37.6, spo2: 99, respiratoryRate: 16 },
    new Date("2023-11-14T11:15:00Z"),
    [{ test: "WBC", value: 10.2 }, { test: "CRP", value: 3 }, { test: "SODIUM", value: 136 }, { test: "POTASSIUM", value: 3.6 }],
    { action: "EDIT", finalDisease: "OTHER", otherText: "Acute viral gastroenteritis", note: "Normal CRP, quick recovery with fluids." },
  );
  {
    const a = await nurse({ fullName: "Amel Haddad", dateOfBirth: "1979-05-20", sex: "FEMALE", chiefComplaint: "Severe right upper abdominal pain since the evening, vomiting, fever", onsetHoursAgo: 6, symptoms: ["ABDOMINAL_PAIN", "NAUSEA_VOMITING", "FEVER"], painScore: 8, painLocation: ["RUQ"], heartRate: 108, systolic: 128, diastolic: 82, temperatureC: 38.4, spo2: 97, respiratoryRate: 20, heightInches: 64, weightLbs: 170, suggestedLabs: "CBC, CRP, LFTs, lipase", otherFindings: "No jaundice at triage" });
    await bay(a);
    await labsDone(a, [{ test: "WBC", value: 15.6 }, { test: "CRP", value: 92 }, { test: "ALP", value: 190 }, { test: "BILIRUBIN_TOTAL", value: 2.3 }, { test: "ALT", value: 72 }, { test: "AST", value: 61 }, { test: "LIPASE", value: 48 }, { test: "HEMOGLOBIN", value: 13.2 }, { test: "PLATELETS", value: 260 }]);
    await forwardToRadiology(a, "RUQ pain, fever, high ALP and bilirubin: gallbladder and bile ducts please", LAB);
    await report(a, { exam: "ULTRASOUND_ABDOMEN", technique: "Transabdominal ultrasound of the right upper quadrant.", findings: "GALLBLADDER: Distended, wall thickened up to 5 mm with mucosal edema. Multiple shadowing gallstones, one 14 mm stone impacted in the neck. Positive sonographic Murphy sign. Small amount of pericholecystic fluid. BILIARY TREE: Common bile duct 7 mm, mildly dilated, no stone seen. LIVER: Normal size and echotexture. PANCREAS: Head and body unremarkable.", impression: "Acute calculous cholecystitis. Mildly dilated common bile duct.", conclusion: "ABNORMAL", sign: true, finish: true });
    await spread(a, minutesAgo(150));
    created.push(["Amel Haddad", "doctor queue: AI final, has 2 old visits in History"]);
  }

  // ---- Karim Mansour: pancreatitis, everything done
  {
    const a = await nurse({ fullName: "Karim Mansour", dateOfBirth: "1968-07-02", sex: "MALE", chiefComplaint: "Severe epigastric pain going to the back since last night, vomiting", onsetHoursAgo: 10, symptoms: ["ABDOMINAL_PAIN", "NAUSEA_VOMITING"], painScore: 9, painLocation: ["EPIGASTRIC"], heartRate: 112, systolic: 104, diastolic: 66, temperatureC: 37.9, spo2: 96, respiratoryRate: 22, heightInches: 70, weightLbs: 205, suggestedLabs: "Lipase, amylase, CBC, LFTs, CRP, lactate, BMP", allergies: [{ substance: "Penicillin", reaction: "Anaphylaxis", severity: "SEVERE" }] });
    await bay(a);
    await labsDone(a, [{ test: "LIPASE", value: 1450 }, { test: "AMYLASE", value: 820 }, { test: "WBC", value: 15.2 }, { test: "CRP", value: 96 }, { test: "ALT", value: 64 }, { test: "AST", value: 58 }, { test: "ALP", value: 110 }, { test: "BILIRUBIN_TOTAL", value: 1.1 }, { test: "LACTATE", value: 2.4 }, { test: "CREATININE", value: 1.3 }, { test: "GLUCOSE", value: 182 }, { test: "CALCIUM", value: 8.1 }]);
    await forwardToRadiology(a, "Very high lipase, please look at the pancreas", LAB);
    await report(a, { exam: "CT_ABDOMEN", technique: "CT abdomen and pelvis with IV contrast.", findings: "PANCREAS: Diffuse enlargement of the pancreas with peripancreatic fat stranding and a small amount of peripancreatic fluid. Normal enhancement, no necrosis, no pseudocyst. GALLBLADDER: Normal, no stones. Common bile duct 5 mm. APPENDIX: Normal. BOWEL: No obstruction, no free air.", impression: "Acute interstitial edematous pancreatitis without necrosis.", conclusion: "ABNORMAL", sign: true, finish: true });
    await spread(a, minutesAgo(170));
    created.push(["Karim Mansour", "doctor queue: AI final"]);
  }

  // ---- Nour Jaziri: no imaging needed, normal labs ("other")
  {
    const a = await nurse({ fullName: "Nour Jaziri", dateOfBirth: "1985-09-30", sex: "FEMALE", chiefComplaint: "Crampy pain all over the belly with diarrhea since yesterday, ate at a restaurant", onsetHoursAgo: 20, symptoms: ["ABDOMINAL_PAIN", "DIARRHEA", "NAUSEA_VOMITING"], painScore: 4, painLocation: ["DIFFUSE"], heartRate: 96, systolic: 112, diastolic: 70, temperatureC: 37.5, spo2: 99, respiratoryRate: 16, suggestedLabs: "CBC, CRP, BMP" });
    await labsDone(a, [{ test: "WBC", value: 9.8 }, { test: "CRP", value: 8 }, { test: "SODIUM", value: 134 }, { test: "POTASSIUM", value: 3.4 }, { test: "CREATININE", value: 0.8 }, { test: "HEMOGLOBIN", value: 12.9 }]);
    await spread(a, minutesAgo(100));
    created.push(["Nour Jaziri", "doctor queue: AI final (no imaging needed)"]);
  }

  // ---- Sara Ben Ali: appendicitis, sent to radiology (waiting for the radiologist)
  {
    const a = await nurse({ fullName: "Sara Ben Ali", dateOfBirth: "2001-02-11", sex: "FEMALE", chiefComplaint: "Pain that started around the navel and moved to the right lower abdomen", onsetHoursAgo: 14, symptoms: ["ABDOMINAL_PAIN", "NAUSEA_VOMITING", "FEVER"], painScore: 7, painLocation: ["RLQ"], heartRate: 98, systolic: 118, diastolic: 74, temperatureC: 38.1, spo2: 99, respiratoryRate: 18, suggestedLabs: "CBC, CRP, BMP" });
    await bay(a);
    await labsDone(a, [{ test: "WBC", value: 14.1 }, { test: "CRP", value: 45 }, { test: "SODIUM", value: 138 }, { test: "CREATININE", value: 0.7 }]);
    await forwardToRadiology(a, "RLQ pain, WBC 14, please check the appendix", LAB);
    await spread(a, minutesAgo(80));
    created.push(["Sara Ben Ali", "radiology queue (write the report there)"]);
  }

  // ---- Leila Mrad: radiology draft started
  {
    const a = await nurse({ fullName: "Leila Mrad", dateOfBirth: "1960-01-08", sex: "FEMALE", chiefComplaint: "Right upper quadrant pain for 2 days, fever and chills", onsetHoursAgo: 48, symptoms: ["ABDOMINAL_PAIN", "FEVER"], painScore: 6, painLocation: ["RUQ", "EPIGASTRIC"], heartRate: 102, systolic: 136, diastolic: 84, temperatureC: 38.7, spo2: 96, respiratoryRate: 20, suggestedLabs: "CBC, CRP, LFTs, lipase" });
    await bay(a);
    await labsDone(a, [{ test: "WBC", value: 13.4 }, { test: "CRP", value: 120 }, { test: "ALP", value: 160 }, { test: "BILIRUBIN_TOTAL", value: 1.4 }, { test: "LIPASE", value: 55 }]);
    await forwardToRadiology(a, "Fever and RUQ pain, gallbladder?", LAB);
    await report(a, { exam: "ULTRASOUND_ABDOMEN", technique: "Transabdominal ultrasound.", findings: "GALLBLADDER: Wall thickening 4 mm, multiple gallstones." });
    await spread(a, minutesAgo(120));
    created.push(["Leila Mrad", "radiology queue: a draft report is waiting to be finished"]);
  }

  // ---- Youssef Gharbi: lab started (2 values), more to type
  {
    const a = await nurse({ fullName: "Youssef Gharbi", dateOfBirth: "1992-04-17", sex: "MALE", chiefComplaint: "Right lower abdominal pain since this morning, no appetite", onsetHoursAgo: 9, symptoms: ["ABDOMINAL_PAIN", "NAUSEA_VOMITING"], painScore: 6, painLocation: ["RLQ", "PERIUMBILICAL"], heartRate: 94, systolic: 124, diastolic: 78, temperatureC: 37.8, spo2: 99, respiratoryRate: 16, suggestedLabs: "CBC, CRP, BMP, urinalysis" });
    await bay(a);
    await labs(a, [{ test: "WBC", value: 13.2 }, { test: "CRP", value: 38 }]);
    await spread(a, minutesAgo(45));
    created.push(["Youssef Gharbi", "lab queue: in progress, finish the labs"]);
  }

  // ---- Hedi Trabelsi: diverticulitis, exam only
  {
    const a = await nurse({ fullName: "Hedi Trabelsi", dateOfBirth: "1951-11-23", sex: "MALE", chiefComplaint: "Left lower abdominal pain for 3 days, constipation", onsetHoursAgo: 72, symptoms: ["ABDOMINAL_PAIN", "CONSTIPATION", "FEVER"], painScore: 6, painLocation: ["LLQ"], heartRate: 94, systolic: 142, diastolic: 88, temperatureC: 38.3, spo2: 97, respiratoryRate: 18, nurseUrgency: "URGENT", nurseNote: "Older patient, fever", suggestedLabs: "CBC, CRP, BMP, lactate" });
    await spread(a, minutesAgo(25));
    created.push(["Hedi Trabelsi", "lab queue: waiting"]);
  }

  // ---- Mehdi Bouaziz: red flag -> Critical
  {
    const a = await nurse({ fullName: "Mehdi Bouaziz", dateOfBirth: "1974-06-05", sex: "MALE", chiefComplaint: "Sudden severe abdominal pain, board-like abdomen", onsetHoursAgo: 2, symptoms: ["ABDOMINAL_PAIN", "NAUSEA_VOMITING"], painScore: 10, painLocation: ["DIFFUSE"], redFlags: ["RIGID_ABDOMEN"], heartRate: 124, systolic: 96, diastolic: 58, temperatureC: 37.4, spo2: 95, respiratoryRate: 24, suggestedLabs: "CBC, lactate, lipase, BMP, coagulation" });
    await spread(a, minutesAgo(6));
    created.push(["Mehdi Bouaziz", "lab queue: Critical (red flag)"]);
  }

  console.log("\nDemo patients ready:");
  for (const [name, where] of created) console.log(`  ${name.padEnd(16)} ${where}`);
  console.log("\nWith the server running (npm run dev), the AI answers each visit within a few seconds to a minute each.");
  console.log("Sign in at http://localhost:4200 as N-1001 / L-2001 / R-3001 / D-4001 (password: Abdolens#2026 unless you changed SEED_PASSWORD).");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeChunkStore();
    await prisma.$disconnect();
  });
