// Everything the Doctor dashboard READS: the queue, the full picture of one visit
// (open or closed), and a patient's history. Nothing here writes.
// The doctor sees everything the other departments saved: that is the job.
import type { Prisma } from "../../../generated/prisma/client.js";
import type { AiStage, UrgencyLevel } from "../../../generated/prisma/enums.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import { buildResultViews, type StaffName, type TestResultView } from "../lab/lab.results.js";
import { buildAlert, evaluateLabs } from "../lab/labRulesEngine.js";
import { buildTimeline, type TimelineItem } from "../radiology/radiology.queries.js";
import { examLabel } from "../radiology/radiology.catalog.js";
import { reportInclude, staffSelect, toReportView } from "../radiology/radiology.reports.js";
import { buildRadiologyAlert, evaluateRadiology } from "../radiology/radiology.rules.js";
import { aiState, buildAiView, latestDataTimes, type AiRow } from "./doctor.ai.js";
import {
  ageYears,
  bloodPressureFlag,
  bmiCategory,
  CLOSE_REASON_LABEL,
  dayParts,
  diseaseLabel,
  heartRateFlag,
  meanArterialPressure,
  monthName,
  oxygenLabel,
  respiratoryRateFlag,
  spo2Flag,
  temperatureFlag,
} from "./doctor.catalog.js";

const AI_STAGE_LABEL: Record<AiStage, string> = { PHYSICAL: "after the exam", LAB: "after the labs", FINAL: "final" };


// ---------------------------------------------------------------- decision view

export const decisionInclude = {
  decidedBy: { select: staffSelect },
  amendments: { orderBy: { amendedAt: "asc" }, include: { amendedBy: { select: staffSelect } } },
} satisfies Prisma.DoctorDecisionInclude;
type DecisionRow = Prisma.DoctorDecisionGetPayload<{ include: typeof decisionInclude }>;

// The decision as the screens show it. `final` is what counts NOW (the latest
// amendment if there is one); `original` is what was signed first.
export function toDecisionView(row: DecisionRow) {
  const last = row.amendments[row.amendments.length - 1];
  const finalDisease = last ? last.finalDisease : row.finalDisease;
  const finalOtherText = last ? last.finalOtherText : row.finalOtherText;
  const agreesNow =
    row.kind === "DIAGNOSIS" && row.aiTopDisease && finalDisease ? finalDisease === row.aiTopDisease : null;
  const badge =
    row.kind === "CLOSED_WITHOUT_DIAGNOSIS"
      ? ("CLOSED_WITHOUT_DIAGNOSIS" as const)
      : agreesNow === true
        ? ("AI_MATCHED" as const) // "AI suggestion matched"
        : agreesNow === false
          ? ("DOCTOR_CHANGED" as const) // "Doctor changed diagnosis"
          : ("NO_AI_ANSWER" as const);
  return {
    id: row.id,
    kind: row.kind,
    badge,
    final: finalDisease
      ? { disease: finalDisease, label: diseaseLabel(finalDisease), otherText: finalOtherText, amended: !!last }
      : null,

    original: row.finalDisease
      ? { disease: row.finalDisease, label: diseaseLabel(row.finalDisease), otherText: row.finalOtherText }
      : null,
    closeReason: row.closeReason ? { reason: row.closeReason, label: CLOSE_REASON_LABEL[row.closeReason] } : null,
    note: row.note,
    ai: row.aiTopDisease
      ? {
          diagnosisId: row.aiDiagnosisId,
          stage: row.aiStage,
          topDisease: row.aiTopDisease,
          topLabel: diseaseLabel(row.aiTopDisease),
          topProbability: row.aiTopProbability, // 0 to 1
          rankOfFinal: row.aiRankOfFinal,
        }
      : null,
    agreed: row.agreed, // as signed
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    amendments: row.amendments.map((amendment) => ({
      id: amendment.id,
      disease: amendment.finalDisease,
      label: diseaseLabel(amendment.finalDisease),
      otherText: amendment.finalOtherText,
      reason: amendment.reason,
      by: amendment.amendedBy,
      at: amendment.amendedAt,
    })),
  };
}

// ---------------------------------------------------------------- queue


// Open visits only. Most severe first, then whoever arrived first.
// Tabs: ?urgency=critical|urgent|standard. `counts` always cover every open visit.
export async function getDoctorQueue(doctorId: string, urgency: "all" | "critical" | "urgent" | "standard") {
  const admissions = await prisma.admission.findMany({
    where: { closeAt: null },
    orderBy: [{ urgency: "desc" }, { arrivedAt: "asc" }],
    include: {
      patient: { select: { id: true, mrn: true, fullName: true, dateOfBirth: true, sex: true } },
      bay: { select: { id: true, code: true, pod: true } },
      attending: { select: { id: true, fullName: true, staffCode: true } },
      physicalRecords: { orderBy: { version: "desc" }, take: 1, select: { chiefComplaint: true, painScore: true } },
      aiDiagnoses: { orderBy: { createdAt: "desc" }, select: { id: true, stage: true, status: true, createdAt: true } },
    },
  });

  const [latestData, closedVisits] = await Promise.all([
    latestDataTimes(prisma, admissions.map((admission) => admission.id)),
    prisma.admission.groupBy({
      by: ["patientId"],
      where: { patientId: { in: [...new Set(admissions.map((admission) => admission.patientId))] }, closeAt: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const historyOf = new Map(closedVisits.map((row) => [row.patientId, row._count._all]));

  const now = Date.now();
  const all = admissions.map((admission) => {
    const ai = aiState(admission.aiDiagnoses as AiRow[], latestData.get(admission.id) ?? null);
    const historyVisits = historyOf.get(admission.patientId) ?? 0;
    return {
      admissionId: admission.id,
      patient: {

        id: admission.patient.id,
        mrn: admission.patient.mrn,
        fullName: admission.patient.fullName,
        ageYears: ageYears(admission.patient.dateOfBirth),
        sex: admission.patient.sex,
      },
      urgency: admission.urgency,
      arrivedAt: admission.arrivedAt,
      elapsedMinutes: Math.max(0, Math.round((now - admission.arrivedAt.getTime()) / 60000)),
      bay: admission.bay,
      chiefComplaint: admission.physicalRecords[0]?.chiefComplaint ?? null,
      labStatus: admission.labStatus,
      radiologyStatus: admission.radiologyStatus,
      // The AI chip: stage of the latest finished answer. No percentage here on purpose.
      ai: { state: ai.state, stage: ai.done?.stage ?? null, outdated: ai.outdated },
      readyForReview: ai.readyForReview,
      attending: admission.attending,
      takenByMe: admission.attendingId === doctorId,
      hasHistory: historyVisits > 0, // false -> the screen shows "No history" instead of the button
      historyVisits,
    };
  });

  const countOf = (level: UrgencyLevel) => all.filter((row) => row.urgency === level).length;
  const counts = {
    all: all.length,
    critical: countOf("CRITICAL"),
    urgent: countOf("URGENT"),
    standard: countOf("STANDARD"),
    readyForReview: all.filter((row) => row.readyForReview).length,
    mine: all.filter((row) => row.takenByMe).length,
  };

  const wanted = urgency === "all" ? null : (urgency.toUpperCase() as UrgencyLevel);
  return { queue: wanted ? all.filter((row) => row.urgency === wanted) : all, counts };
}

// ---------------------------------------------------------------- one visit

const FLAG_RANK: Record<string, number> = {
  CRITICAL_HIGH: 3, CRITICAL_LOW: 3, URGENT_HIGH: 2, URGENT_LOW: 2, HIGH: 1, LOW: 1, NORMAL: 0,
};

// Abnormal tests first (worst first), then the normal ones in the catalog's order.
function sortLabs(results: TestResultView[]): TestResultView[] {
  return results
    .map((result, index) => ({ result, index }))
    .sort((a, b) => FLAG_RANK[b.result.flag]! - FLAG_RANK[a.result.flag]! || a.index - b.index)
    .map((entry) => entry.result);
}

const measure = <T extends string>(value: number | null, flag: T | null, unit: string) => ({ value, unit, flag });

// The doctor's own steps, to add to the shared timeline.
function doctorSteps(input: {
  doctorEvents: { type: string; note: string | null; doneAt: Date; doneBy: StaffName }[];
  aiRows: { stage: AiStage; status: string; createdAt: Date }[];
  decision: DecisionRow | null;
}): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const event of input.doctorEvents) {
    if (event.type === "CASE_TAKEN") items.push({ at: event.doneAt, stage: "DOCTOR", label: "Case taken by the doctor", by: event.doneBy, note: event.note });
    else if (event.type === "CASE_RELEASED") items.push({ at: event.doneAt, stage: "DOCTOR", label: "Case released by the doctor", by: event.doneBy, note: null });
    // RADIOLOGY_REQUESTED is added by buildTimeline (radiology shows it too)
  }

  for (const row of input.aiRows) {
    if (row.status === "DONE") items.push({ at: row.createdAt, stage: "AI", label: `AI answer (${AI_STAGE_LABEL[row.stage]})`, by: null, note: null });
  }
  if (input.decision) {
    const decision = input.decision;
    items.push({
      at: decision.decidedAt,
      stage: "DOCTOR",
      label:
        decision.kind === "DIAGNOSIS"
          ? `Decision signed: ${diseaseLabel(decision.finalDisease!)}`
          : `Visit closed without a diagnosis (${CLOSE_REASON_LABEL[decision.closeReason!]})`,
      by: decision.decidedBy,
      note: decision.note,
    });
    for (const amendment of decision.amendments) {
      items.push({ at: amendment.amendedAt, stage: "DOCTOR", label: `Decision amended: ${diseaseLabel(amendment.finalDisease)}`, by: amendment.amendedBy, note: amendment.reason });
    }
  }
  return items;
}

// Everything the doctor's case page needs for ONE visit (open or closed).
// Every write answers with this same shape, so the screen redraws from the reply.
export async function getDoctorCase(admissionId: string, doctorId: string) {
  const admission = await prisma.admission.findUnique({
    where: { id: admissionId },
    include: {
      patient: {
        select: {
          id: true, mrn: true, nationalId: true, fullName: true, dateOfBirth: true, sex: true,
          allergies: {

            where: { removedAt: null },
            orderBy: { recordedAt: "asc" },
            select: { substance: true, reaction: true, severity: true, recordedAt: true },
          },
        },
      },
      bay: { select: { id: true, code: true, pod: true } },
      attending: { select: { id: true, fullName: true, staffCode: true } },
      physicalRecords: { orderBy: { version: "asc" }, include: { signedBy: { select: staffSelect } } },
      labReadings: {
        where: { voidedAt: null },
        orderBy: { enteredAt: "asc" },
        select: { id: true, test: true, value: true, enteredAt: true, enteredBy: { select: staffSelect } },
      },
      labEvents: {
        where: { type: { in: ["BAY_ASSIGNED", "COMPLETED", "REOPENED", "FORWARDED_TO_RADIOLOGY", "URGENCY_RAISED", "URGENCY_DOWNGRADED"] } },
        orderBy: { doneAt: "asc" },
        include: { doneBy: { select: staffSelect } },
      },
      radiologyReports: { orderBy: { createdAt: "asc" }, include: reportInclude },
      radiologyEvents: { orderBy: { doneAt: "asc" }, include: { doneBy: { select: staffSelect } } },
      aiDiagnoses: { orderBy: { createdAt: "desc" } },
      doctorEvents: { orderBy: { doneAt: "asc" }, include: { doneBy: { select: staffSelect } } },
      doctorDecision: { include: decisionInclude },
    },
  });
  if (!admission) throw new HttpError(404, "Admission not found.");

  const [latestData, otherClosedVisits] = await Promise.all([
    latestDataTimes(prisma, [admission.id]),
    prisma.admission.count({ where: { patientId: admission.patientId, closeAt: { not: null }, id: { not: admission.id } } }),
  ]);


  const open = admission.closeAt === null;
  const mine = admission.attendingId === doctorId;
  const record = admission.physicalRecords[admission.physicalRecords.length - 1] ?? null;
  const decision = admission.doctorDecision;

  // Labs
  const labViews = buildResultViews(admission.labReadings);
  const labAlert = buildAlert(evaluateLabs(labViews), admission.urgency, labViews.length);
  // Radiology (drafts are work in progress: the doctor only reads signed reports)
  const live = admission.radiologyReports.filter((report) => report.voidedAt === null);
  const signed = live.filter((report) => report.status === "SIGNED");
  const radiologyEvaluation = evaluateRadiology(
    signed.flatMap((report) =>
      report.conclusion ? [{ id: report.id, exam: report.exam, conclusion: report.conclusion, impression: report.impression }] : [],
    ),
  );
  const radiologyAlert = buildRadiologyAlert(radiologyEvaluation, admission.urgency, signed.length);

  const timeline = [
    ...buildTimeline({
      physicalRecords: admission.physicalRecords,
      firstReading: admission.labReadings[0] ?? null,
      labEvents: admission.labEvents,
      reports: admission.radiologyReports,
      radiologyEvents: admission.radiologyEvents,
      doctorRequests: admission.doctorEvents.filter((event) => event.type === "RADIOLOGY_REQUESTED"),
    }),
    ...doctorSteps({ doctorEvents: admission.doctorEvents, aiRows: admission.aiDiagnoses, decision }),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  const labWorking = admission.labStatus === "PENDING" || admission.labStatus === "IN_PROGRESS";

  const radiologyWorking = admission.radiologyStatus === "PENDING" || admission.radiologyStatus === "IN_PROGRESS";

  const aiView = buildAiView(admission.aiDiagnoses as AiRow[], latestData.get(admission.id) ?? null);

  return {
    admission: {
      id: admission.id,
      urgency: admission.urgency,
      arrivedAt: admission.arrivedAt,
      closedAt: admission.closeAt,
      readOnly: !open, // a closed visit can be read, never changed
      bay: admission.bay,
      labStatus: admission.labStatus,
      radiologyStatus: admission.radiologyStatus,
      // The screen asks "Lab is still working. Close anyway?" when either is true.
      pendingWork: { lab: labWorking, radiology: radiologyWorking },
      attending: admission.attending ? { ...admission.attending, since: admission.attendingAt } : null,
      takenByMe: mine,
    },
    patient: {
      id: admission.patient.id,
      mrn: admission.patient.mrn,
      nationalId: admission.patient.nationalId,
      fullName: admission.patient.fullName,
      dateOfBirth: admission.patient.dateOfBirth,
      ageYears: ageYears(admission.patient.dateOfBirth),
      sex: admission.patient.sex,
      allergies: admission.patient.allergies, // the red safety alerts
      hasHistory: otherClosedVisits > 0,
      historyVisits: otherClosedVisits,
    },
    complaint: record && {
      text: record.chiefComplaint,
      onsetHoursAgo: record.onsetHoursAgo,

      // "Onset ~23:30": arrival minus the hours the nurse noted
      onsetAt: record.onsetHoursAgo === null ? null : new Date(admission.arrivedAt.getTime() - record.onsetHoursAgo * 3600_000),
      painScore: record.painScore,
      painLocations: record.painLocation,
      symptoms: record.symptoms,
      redFlags: record.redFlags,
      otherFindings: record.otherFindings,
      suggestedLabs: record.suggestedLabs,
    },
    vitals: record && {
      version: record.version,
      savedAt: record.signedAt,
      savedBy: record.signedBy,
      heartRate: measure(record.heartRate, heartRateFlag(record.heartRate), "bpm"),
      bloodPressure: {
        systolic: record.systolic,
        diastolic: record.diastolic,
        map: meanArterialPressure(record.systolic, record.diastolic),
        unit: "mmHg",
        flag: bloodPressureFlag(record.systolic, record.diastolic),
      },
      temperature: measure(record.temperatureC, temperatureFlag(record.temperatureC), "°C"),
      spo2: { ...measure(record.spo2, spo2Flag(record.spo2), "%"), oxygen: oxygenLabel(record.fio2Percent) },
      respiratoryRate: measure(record.respiratoryRate, respiratoryRateFlag(record.respiratoryRate), "/min"),
    },
    body: record && {
      heightInches: record.heightInches,
      weightLbs: record.weightLbs,
      bmi: record.bmi,
      bmiCategory: bmiCategory(record.bmi),
    },
    labs: {

      status: admission.labStatus,
      testCount: labViews.length,
      abnormalCount: labViews.filter((view) => view.flag !== "NORMAL").length,
      results: sortLabs(labViews),
    },
    radiology: {
      status: admission.radiologyStatus,
      reports: signed.map(toReportView),
      draftsInProgress: live.filter((report) => report.status === "DRAFT").length,
    },
    // Only alarms that are about the patient (the lab's and radiologist's own
    // "you may downgrade" cards are not for the doctor).
    alerts: {
      lab: labAlert && labAlert.kind !== "NEEDS_DECISION" ? labAlert : null,
      radiology: radiologyAlert && radiologyAlert.kind !== "NO_ACUTE_FINDING" ? radiologyAlert : null,
    },
    ai: aiView,
    decision: decision ? toDecisionView(decision) : null,
    timeline,
    actions: {
      canTake: open && admission.attendingId === null,
      canTakeOver: open && admission.attendingId !== null && !mine,
      canRelease: open && mine,
      canRequestRadiology: open && mine && (admission.radiologyStatus === "NOT_REQUESTED" || admission.radiologyStatus === "DONE"),
      canDecide: open && mine,
      canAmend: !open && decision?.kind === "DIAGNOSIS",
      canRerunAi: open && record !== null && aiView.state !== "RUNNING",
    },
  };
}

// ---------------------------------------------------------------- patient history


// A patient's visits grouped Year > Month > Day (newest first), with the doctor's
// decision on each, plus the vitals of every visit for the trend charts.
export async function getDoctorPatientHistory(patientId: string) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: {
      id: true, mrn: true, nationalId: true, fullName: true, dateOfBirth: true, sex: true,
      allergies: {
        where: { removedAt: null },
        orderBy: { recordedAt: "asc" },
        select: { substance: true, reaction: true, severity: true, recordedAt: true },
      },
    },
  });
  if (!patient) throw new HttpError(404, "Patient not found.");

  const admissions = await prisma.admission.findMany({
    where: { patientId },
    orderBy: { arrivedAt: "desc" },
    include: {
      bay: { select: { code: true } },
      physicalRecords: { orderBy: { version: "desc" }, take: 1 },
      radiologyReports: { where: { status: "SIGNED", voidedAt: null }, orderBy: { createdAt: "asc" }, select: { exam: true, conclusion: true } },
      aiDiagnoses: { orderBy: { createdAt: "desc" }, take: 5 },
      doctorDecision: { include: decisionInclude },
    },
  });

  const cards = admissions.map((admission) => {
    const active = admission.closeAt === null;
    const ai = buildAiView(admission.aiDiagnoses as AiRow[], null).current;
    const top = ai?.differentials[0] ?? null;

    return {
      admissionId: admission.id,
      arrivedAt: admission.arrivedAt,
      closedAt: admission.closeAt,
      active, // true = today's open visit ("Active episode")
      urgency: admission.urgency,
      bay: admission.bay?.code ?? null,
      chiefComplaint: admission.physicalRecords[0]?.chiefComplaint ?? null,
      painScore: admission.physicalRecords[0]?.painScore ?? null,
      radiologyExams: admission.radiologyReports.map((report) => ({
        exam: report.exam,
        label: examLabel(report.exam),
        conclusion: report.conclusion,
      })),
      // The AI's current top answer, only for the open visit (closed visits show it inside `decision.ai`).
      aiTop: active && top ? { disease: top.disease, label: top.label, probability: top.probability, stage: ai!.stage } : null,
      decision: admission.doctorDecision ? toDecisionView(admission.doctorDecision) : null,
    };
  });

  // Year > Month > Day, on the hospital's clock. Cards are newest first, so the
  // last group is always the one to add to.
  const years: {
    year: number;
    months: { month: number; monthName: string; days: { date: string; visits: typeof cards }[] }[];
  }[] = [];
  for (const card of cards) {
    const { year, month, day } = dayParts(card.arrivedAt, env.HOSPITAL_TIME_ZONE);
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    let yearGroup = years[years.length - 1];
    if (!yearGroup || yearGroup.year !== year) years.push((yearGroup = { year, months: [] }));
    let monthGroup = yearGroup.months[yearGroup.months.length - 1];

    if (!monthGroup || monthGroup.month !== month) yearGroup.months.push((monthGroup = { month, monthName: monthName(month), days: [] }));
    let dayGroup = monthGroup.days[monthGroup.days.length - 1];
    if (!dayGroup || dayGroup.date !== date) monthGroup.days.push((dayGroup = { date, visits: [] }));
    dayGroup.visits.push(card);
  }

  // The last saved vitals of every visit, oldest first (for the little charts).
  const vitalsTrend = [...admissions].reverse().flatMap((admission) => {
    const record = admission.physicalRecords[0];
    if (!record) return [];
    return [
      {
        admissionId: admission.id,
        at: admission.arrivedAt,
        temperature: measure(record.temperatureC, temperatureFlag(record.temperatureC), "°C"),
        heartRate: measure(record.heartRate, heartRateFlag(record.heartRate), "bpm"),
        systolic: record.systolic,
        diastolic: record.diastolic,
        bloodPressureFlag: bloodPressureFlag(record.systolic, record.diastolic),
        spo2: measure(record.spo2, spo2Flag(record.spo2), "%"),
        respiratoryRate: measure(record.respiratoryRate, respiratoryRateFlag(record.respiratoryRate), "/min"),
      },
    ];
  });

  return {
    patient: { ...patient, ageYears: ageYears(patient.dateOfBirth) },
    totals: { visits: admissions.length, closedVisits: admissions.filter((admission) => admission.closeAt !== null).length },
    years,
    vitalsTrend,
  };
}