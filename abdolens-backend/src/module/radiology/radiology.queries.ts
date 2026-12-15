// Everything the Radiology dashboard READS: the queue, and the full picture of one
// visit (patient, reports, buttons that make sense, timeline). Nothing here writes.
//
// Privacy rule of this department: the radiologist never receives vitals, lab values
// or the physical-exam text. He gets the patient, the reason for the exam, and a
// timeline of WHAT happened WHEN (names and times only). Lab values are read here
// only to decide whether the "Downgrade to Standard" button may be shown.
import type {
  LabEventType,
  RadiologyEventType,
  RadiologyExam,
  StepStatus,
  UrgencyLevel,
} from "../../../generated/prisma/enums.js";
import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import { buildResultViews, type StaffName } from "../lab/lab.results.js";
import { evaluateLabs } from "../lab/labRulesEngine.js";
import { URGENCY_RANK } from "../nurse/nurse.constants.js";
import { examLabel } from "./radiology.catalog.js";
import { reportInclude, staffSelect, toReportView } from "./radiology.reports.js";
import { buildRadiologyAlert, evaluateRadiology } from "./radiology.rules.js";

const LEVEL_LABEL: Record<UrgencyLevel, string> = { STANDARD: "Standard", URGENT: "Urgent", CRITICAL: "Critical" };

function ageYears(dateOfBirth: Date, now = new Date()): number {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthGap = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (monthGap < 0 || (monthGap === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

// The radiology queue: open visits where radiology was requested and is not done.
// Most severe first, then whoever arrived first. Tabs: ?urgency=critical|urgent|standard.
// `counts` is for the tab numbers (always all requested visits, whatever the filters).
export async function getRadiologyQueue(
  status: "all" | "pending" | "in_progress",
  urgency: "all" | "critical" | "urgent" | "standard",
) {
  const statuses: StepStatus[] =
    status === "pending" ? ["PENDING"] : status === "in_progress" ? ["IN_PROGRESS"] : ["PENDING", "IN_PROGRESS"];
  const urgencyFilter = urgency === "all" ? undefined : (urgency.toUpperCase() as UrgencyLevel);

  const [admissions, grouped] = await Promise.all([
    prisma.admission.findMany({
      where: { closeAt: null, radiologyStatus: { in: statuses }, ...(urgencyFilter ? { urgency: urgencyFilter } : {}) },
      orderBy: [{ urgency: "desc" }, { arrivedAt: "asc" }],
      include: {
        patient: { select: { id: true, mrn: true, fullName: true, dateOfBirth: true, sex: true } },
        bay: { select: { id: true, code: true, pod: true } },
        physicalRecords: { orderBy: { version: "desc" }, take: 1, select: { chiefComplaint: true } },
        radiologyReports: { where: { voidedAt: null }, orderBy: { createdAt: "asc" }, select: { exam: true, status: true } },
        labEvents: {
          where: { type: "FORWARDED_TO_RADIOLOGY" },
          orderBy: { doneAt: "desc" },
          take: 1,
          include: { doneBy: { select: staffSelect } },
        },
        doctorEvents: {
          where: { type: "RADIOLOGY_REQUESTED" },
          orderBy: { doneAt: "desc" },
          take: 1,
          include: { doneBy: { select: staffSelect } },
        },
      },
    }),
    prisma.admission.groupBy({
      by: ["urgency"],
      where: { closeAt: null, radiologyStatus: { in: ["PENDING", "IN_PROGRESS"] } },
      _count: { _all: true },
    }),
  ]);

  const countOf = (level: UrgencyLevel) => grouped.find((row) => row.urgency === level)?._count._all ?? 0;
  const counts = {
    all: grouped.reduce((sum, row) => sum + row._count._all, 0),
    critical: countOf("CRITICAL"),
    urgent: countOf("URGENT"),
    standard: countOf("STANDARD"),
  };

  const now = Date.now();
  const queue = admissions.map((admission) => {
    // Who asked for radiology: the lab (forward) or the doctor, whichever asked last.
    const request = latestRequest(admission.labEvents[0], admission.doctorEvents[0]);
    const since = request?.at ?? admission.arrivedAt;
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
      radiologyStatus: admission.radiologyStatus,
      arrivedAt: admission.arrivedAt,
      requestedAt: request?.at ?? null,
      waitingMinutes: Math.max(0, Math.round((now - since.getTime()) / 60000)), // since the request
      bay: admission.bay, // where the patient is (read only)
      // What to look for: the note written when radiology was requested, else the complaint.
      reason: request?.note ?? admission.physicalRecords[0]?.chiefComplaint ?? null,
      requestedBy: request ? { source: request.source, ...request.by } : null,
      suggestedExam: request?.exam ? { exam: request.exam, label: examLabel(request.exam) } : null, // only a doctor can suggest one
      exams: admission.radiologyReports.map((report) => ({
        exam: report.exam,
        label: examLabel(report.exam),
        status: report.status,
      })),
      draftReports: admission.radiologyReports.filter((report) => report.status === "DRAFT").length,
      signedReports: admission.radiologyReports.filter((report) => report.status === "SIGNED").length,
    };
  });

  return { queue, counts };
}

type RequestInfo = { source: "LAB" | "DOCTOR"; note: string | null; by: StaffName; at: Date; exam: RadiologyExam | null };

// Radiology can be asked for by the lab ("Forward to radiology") or by the doctor
// ("Request radiology"). The LATEST ask is the one that counts.
function latestRequest(
  lab: { note: string | null; doneBy: StaffName; doneAt: Date } | null | undefined,
  doctor: { note: string | null; exam: RadiologyExam | null; doneBy: StaffName; doneAt: Date } | null | undefined,
): RequestInfo | null {
  const fromLab: RequestInfo | null = lab ? { source: "LAB", note: lab.note, by: lab.doneBy, at: lab.doneAt, exam: null } : null;
  const fromDoctor: RequestInfo | null = doctor ? { source: "DOCTOR", note: doctor.note, by: doctor.doneBy, at: doctor.doneAt, exam: doctor.exam } : null;
  if (fromLab && fromDoctor) return fromDoctor.at.getTime() >= fromLab.at.getTime() ? fromDoctor : fromLab;
  return fromLab ?? fromDoctor;
}

// "stage" also has DOCTOR and AI: only the doctor's own screen adds the AI steps.
export type TimelineItem = {
  at: Date;
  stage: "PHYSICAL" | "LAB" | "RADIOLOGY" | "DOCTOR" | "AI";
  label: string;
  by: StaffName | null;
  note: string | null;
};

// One list "what happened when" across the departments: names and times only,
// never a value. Physical (registered), lab (started, done, sent to radiology),
// then this department's own steps.
export function buildTimeline(input: {
  physicalRecords: { version: number; signedAt: Date; signedBy: StaffName }[];
  firstReading: { enteredAt: Date; enteredBy: StaffName } | null;
  labEvents: { type: LabEventType; note: string | null; urgencyAfter: UrgencyLevel | null; doneAt: Date; doneBy: StaffName }[];
  reports: { id: string; exam: RadiologyExam; createdAt: Date; createdBy: StaffName }[];
  radiologyEvents: {
    type: RadiologyEventType;
    note: string | null;
    reportId: string | null;
    urgencyAfter: UrgencyLevel | null;
    doneAt: Date;
    doneBy: StaffName;
  }[];
  // The doctor's "Request radiology" clicks (oldest first or newest first, any order).
  doctorRequests: { note: string | null; doneAt: Date; doneBy: StaffName }[];
}): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const record of input.physicalRecords) {
    items.push({
      at: record.signedAt,
      stage: "PHYSICAL",
      label: record.version === 1 ? "Registered at triage (physical exam)" : `Physical exam updated (version ${record.version})`,
      by: record.signedBy,
      note: null,
    });
  }

  if (input.firstReading) {
    items.push({ at: input.firstReading.enteredAt, stage: "LAB", label: "Lab started", by: input.firstReading.enteredBy, note: null });
  }
  for (const event of input.labEvents) {
    const base = { at: event.doneAt, stage: "LAB" as const, by: event.doneBy, note: null as string | null };
    // The lab takes the patient: he is placed in a bed (the note says which one, e.g. "Assigned to Bay 05.").
    if (event.type === "BAY_ASSIGNED") items.push({ ...base, label: (event.note ?? "Placed in a bay").replace(/\.$/, "").replace("Assigned to", "Placed in") });
    else if (event.type === "COMPLETED") items.push({ ...base, label: "Lab results done" });
    else if (event.type === "REOPENED") items.push({ ...base, label: "Lab results reopened" });
    else if (event.type === "FORWARDED_TO_RADIOLOGY") items.push({ ...base, label: "Sent to radiology", note: event.note });
    else if (event.type === "URGENCY_RAISED" && event.urgencyAfter) {
      items.push({ ...base, label: `Urgency raised to ${LEVEL_LABEL[event.urgencyAfter]} (lab)` });
    } else if (event.type === "URGENCY_DOWNGRADED" && event.urgencyAfter) {
      items.push({ ...base, label: `Urgency lowered to ${LEVEL_LABEL[event.urgencyAfter]} (lab)` });
    }
  }

  for (const request of input.doctorRequests) {
    items.push({ at: request.doneAt, stage: "DOCTOR", label: "Radiology requested by the doctor", by: request.doneBy, note: request.note });
  }

  const examOf = new Map(input.reports.map((report) => [report.id, report.exam]));
  for (const report of input.reports) {
    items.push({
      at: report.createdAt,
      stage: "RADIOLOGY",
      label: `${examLabel(report.exam)}: report started`,
      by: report.createdBy,
      note: null,
    });
  }
  for (const event of input.radiologyEvents) {
    const exam = event.reportId ? examOf.get(event.reportId) : undefined;
    const prefix = exam ? `${examLabel(exam)}: ` : "";
    const base = { at: event.doneAt, stage: "RADIOLOGY" as const, by: event.doneBy, note: event.note };
    switch (event.type) {
      case "REPORT_SIGNED":
        items.push({ ...base, label: `${prefix}report signed`, note: null });
        break;
      case "REPORT_VOIDED":
        items.push({ ...base, label: `${prefix}report voided` });
        break;
      case "ADDENDUM_ADDED":
        items.push({ ...base, label: `${prefix}addendum added`, note: null });
        break;
      case "URGENCY_RAISED":
        items.push({ ...base, label: `Urgency raised to ${LEVEL_LABEL[event.urgencyAfter ?? "STANDARD"]} (radiology)`, note: null });
        break;
      case "URGENCY_DOWNGRADED":
        items.push({ ...base, label: "Urgency lowered to Standard (radiology)" });
        break;
      case "REQUEST_CANCELLED":
        items.push({ ...base, label: "Radiology request cancelled" });
        break;
      case "COMPLETED":
        items.push({ ...base, label: "Radiology done" });
        break;
      case "REOPENED":
        items.push({ ...base, label: "Radiology reopened" });
        break;
    }
  }

  // Oldest first. The sort is stable, so equal times keep physical -> lab -> radiology order.
  return items.sort((a, b) => a.at.getTime() - b.at.getTime());
}

// Everything the radiology screen needs for ONE visit. Every write below returns
// this same shape, so the screen can simply redraw from the reply.
export async function getAdmissionDetail(admissionId: string) {
  const admission = await prisma.admission.findUnique({
    where: { id: admissionId },
    include: {
      patient: {
        select: {
          id: true,
          mrn: true,
          fullName: true,
          dateOfBirth: true,
          sex: true,
          allergies: { where: { removedAt: null }, select: { substance: true, reaction: true, severity: true } },
        },
      },
      bay: { select: { id: true, code: true, pod: true } },
      physicalRecords: {
        orderBy: { version: "asc" },
        select: { version: true, signedAt: true, chiefComplaint: true, signedBy: { select: staffSelect } },
      },
      // Only used to judge a downgrade and to date "Lab started". Never returned.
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
      doctorEvents: {
        where: { type: "RADIOLOGY_REQUESTED" },
        orderBy: { doneAt: "asc" },
        include: { doneBy: { select: staffSelect } },
      },
    },
  });
  if (!admission) throw new HttpError(404, "Admission not found.");

  const status = admission.radiologyStatus;
  const open = admission.closeAt === null;
  const workable = open && (status === "PENDING" || status === "IN_PROGRESS");

  const live = admission.radiologyReports.filter((report) => report.voidedAt === null);
  const drafts = live.filter((report) => report.status === "DRAFT");
  const signed = live.filter((report) => report.status === "SIGNED");
  const evaluation = evaluateRadiology(
    signed.flatMap((report) =>
      report.conclusion
        ? [{ id: report.id, exam: report.exam, conclusion: report.conclusion, impression: report.impression }]
        : [],
    ),
  );
  const alert = buildRadiologyAlert(evaluation, admission.urgency, signed.length);
  const labsAreCalm = evaluateLabs(buildResultViews(admission.labReadings)).level === "STANDARD";

  const forward = [...admission.labEvents].reverse().find((event) => event.type === "FORWARDED_TO_RADIOLOGY");
  const doctorAsk = admission.doctorEvents[admission.doctorEvents.length - 1];
  const request = status !== "NOT_REQUESTED" ? latestRequest(forward, doctorAsk) : null;
  const latestRecord = admission.physicalRecords[admission.physicalRecords.length - 1];

  return {
    admission: {
      id: admission.id,
      urgency: admission.urgency,
      radiologyStatus: status,
      arrivedAt: admission.arrivedAt,
      closedAt: admission.closeAt,
      readOnly: !open, // a closed visit can be read, never changed
      bay: admission.bay, // where the patient is (read only)
    },
    patient: {
      id: admission.patient.id,
      mrn: admission.patient.mrn,
      fullName: admission.patient.fullName,
      dateOfBirth: admission.patient.dateOfBirth,
      ageYears: ageYears(admission.patient.dateOfBirth),
      sex: admission.patient.sex,
      allergies: admission.patient.allergies, // small safety chip (contrast, drugs)
    },
    // who asked for radiology (LAB or DOCTOR), when, the note they wrote, and the exam a doctor suggested
    request: request && {
      source: request.source,
      note: request.note,
      by: request.by,
      at: request.at,
      suggestedExam: request.exam ? { exam: request.exam, label: examLabel(request.exam) } : null,
    },
    // What to look for: the request note, else the chief complaint. One line of text.
    reasonForExam: request?.note ?? latestRecord?.chiefComplaint ?? null,
    reports: live.map((report) => ({
      ...toReportView(report),
      actions: {
        canEdit: workable && report.status === "DRAFT",
        canSign: workable && report.status === "DRAFT",
        canVoid: workable,
        canAddAddendum: open && report.status === "SIGNED",
      },
    })),
    alert, // the red / orange / blue-grey card, or null
    // Which buttons make sense right now (the server still re-checks every click).
    actions: {
      canCreateReport: workable,
      canComplete: workable && drafts.length === 0 && signed.length > 0,
      canReopen: open && status === "DONE",
      canDowngrade:
        open &&
        (status === "IN_PROGRESS" || status === "DONE") &&
        URGENCY_RANK[admission.urgency] > 0 &&
        signed.length > 0 &&
        evaluation.level === "STANDARD" &&
        labsAreCalm,
      canCancelRequest: workable && status === "PENDING" && live.length === 0,
    },
    timeline: buildTimeline({
      physicalRecords: admission.physicalRecords,
      firstReading: admission.labReadings[0] ?? null,
      labEvents: admission.labEvents,
      reports: admission.radiologyReports,
      radiologyEvents: admission.radiologyEvents,
      doctorRequests: admission.doctorEvents,
    }),
  };
}