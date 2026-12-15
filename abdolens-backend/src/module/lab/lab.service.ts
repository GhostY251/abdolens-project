// Everything the Lab dashboard does. Rules of this file:
//  - Every write is signed (who + when) and nothing is edited in place:
//    readings are appended (a wrong one is VOIDED), decisions go in LabEvent.
//  - Every write runs in ONE transaction, so a failure leaves nothing half-done.
//  - Urgency only goes UP automatically. It goes DOWN only when a lab person
//    presses "Downgrade to Standard" (signed) and the labs really are normal.
import type { Prisma } from "../../../generated/prisma/client.js";
import type { LabTest, StepStatus } from "../../../generated/prisma/enums.js";
import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import { URGENCY_RANK } from "../nurse/nurse.constants.js";
import { buildResultViews } from "./lab.results.js";
import type { ReadingInput } from "./lab.schemas.js";
import { buildAlert, evaluateLabs, type LabAlert } from "./labRulesEngine.js";

type Db = Prisma.TransactionClient;

const staffSelect = { fullName: true, staffCode: true } as const;

function ageYears(dateOfBirth: Date, now = new Date()): number {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthGap = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (monthGap < 0 || (monthGap === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

// The alert as plain JSON, to keep a copy inside a LabEvent.
function snapshotOf(alert: LabAlert | null): Prisma.InputJsonValue | undefined {
  return alert ? (alert as unknown as Prisma.InputJsonValue) : undefined;
}

const cleanNote = (note: string | undefined) => (note && note.length > 0 ? note : undefined);


// ---------------------------------------------------------------- guards

async function getOpenAdmission(tx: Db, admissionId: string) {
  const admission = await tx.admission.findUnique({ where: { id: admissionId } });
  if (!admission) throw new HttpError(404, "Admission not found.");
  if (admission.closeAt) {
    throw new HttpError(409, "This visit is closed. Lab data can no longer be changed.");
  }
  return admission;
}

function assertNotDone(labStatus: StepStatus) {
  if (labStatus === "DONE") {
    throw new HttpError(409, "The lab results are marked done. Reopen them first.");
  }
}

// ---------------------------------------------------------------- results

// Current (not voided) readings of a visit -> per-test summary + the alarm.
async function loadResults(db: Db, admissionId: string) {
  const rows = await db.labReading.findMany({
    where: { admissionId, voidedAt: null },
    orderBy: { enteredAt: "asc" },
    select: { id: true, test: true, value: true, enteredAt: true, enteredBy: { select: staffSelect } },
  });
  const results = buildResultViews(rows);
  return { results, evaluation: evaluateLabs(results) };
}

// Adds new readings. A value equal to the latest saved value of that test is

// skipped: it changes nothing (first / min / max / current stay the same) and
// it protects against a double click or a screen that re-sends the whole form.
async function appendReadings(tx: Db, admissionId: string, inputs: ReadingInput[], staffId: string) {
  const existing = await tx.labReading.findMany({
    where: { admissionId, voidedAt: null, test: { in: inputs.map((input) => input.test) } },
    orderBy: { enteredAt: "asc" },
    select: { test: true, value: true },
  });
  const latest = new Map<LabTest, number>();
  for (const row of existing) latest.set(row.test, row.value);

  const fresh = inputs.filter((input) => latest.get(input.test) !== input.value);
  const unchanged = inputs.filter((input) => latest.get(input.test) === input.value).map((input) => input.test);

  if (fresh.length > 0) {
    await tx.labReading.createMany({
      data: fresh.map((input) => ({
        admissionId,
        test: input.test,
        value: input.value,
        enteredById: staffId,
      })),
    });
  }
  return { saved: fresh.map((input) => input.test), unchanged };
}

// After results change: PENDING -> IN_PROGRESS, and raise the urgency if the
// labs are worse than what the admission says now (raise only, never lower).
async function refreshFromResults(tx: Db, admissionId: string, staffId: string) {
  const admission = await tx.admission.findUniqueOrThrow({ where: { id: admissionId } });
  const { results, evaluation } = await loadResults(tx, admissionId);


  if (results.length > 0 && admission.labStatus === "PENDING") {
    await tx.admission.update({ where: { id: admissionId }, data: { labStatus: "IN_PROGRESS" } });
  }

  let urgency = admission.urgency;
  if (URGENCY_RANK[evaluation.level] > URGENCY_RANK[urgency]) {
    await tx.admission.update({ where: { id: admissionId }, data: { urgency: evaluation.level } });
    await tx.labEvent.create({
      data: {
        admissionId,
        type: "URGENCY_RAISED",
        note: "The lab values raised the urgency automatically.",
        urgencyBefore: urgency,
        urgencyAfter: evaluation.level,
        alertSnapshot: snapshotOf(buildAlert(evaluation, evaluation.level, results.length)),
        doneById: staffId,
      },
    });
    urgency = evaluation.level;
  }

  return { results, evaluation, urgency };
}

// ---------------------------------------------------------------- reading

// The lab's own queue: open visits whose lab is not done. Most severe first,
// then whoever arrived first. Patients already started (IN_PROGRESS, usually
// waiting in a bay) are in the same list: filter with ?status=in_progress.
export async function getLabQueue(status: "all" | "pending" | "in_progress") {
  const statuses: StepStatus[] =

    status === "pending" ? ["PENDING"] : status === "in_progress" ? ["IN_PROGRESS"] : ["PENDING", "IN_PROGRESS"];

  const admissions = await prisma.admission.findMany({
    where: { closeAt: null, labStatus: { in: statuses } },
    orderBy: [{ urgency: "desc" }, { arrivedAt: "asc" }],
    include: {
      patient: { select: { id: true, mrn: true, fullName: true, dateOfBirth: true, sex: true } },
      bay: { select: { id: true, code: true, pod: true } },
      physicalRecords: {
        orderBy: { version: "desc" },
        take: 1,
        select: { chiefComplaint: true, suggestedLabs: true },
      },
      labReadings: { where: { voidedAt: null }, select: { test: true } },
    },
  });

  const now = Date.now();
  return admissions.map((admission) => {
    const record = admission.physicalRecords[0];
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
      labStatus: admission.labStatus,
      radiologyStatus: admission.radiologyStatus,

      arrivedAt: admission.arrivedAt,
      waitingMinutes: Math.max(0, Math.round((now - admission.arrivedAt.getTime()) / 60000)),
      bay: admission.bay,
      chiefComplaint: record?.chiefComplaint ?? null,
      suggestedLabs: record?.suggestedLabs ?? null,
      testsEntered: [...new Set(admission.labReadings.map((reading) => reading.test))],
    };
  });
}

// Everything the lab screen needs for ONE visit. Every write below returns this
// same shape, so the screen can simply redraw from the reply.
export async function getAdmissionDetail(admissionId: string) {
  const admission = await prisma.admission.findUnique({
    where: { id: admissionId },
    include: {
      patient: { select: { id: true, mrn: true, fullName: true, dateOfBirth: true, sex: true } },
      bay: { select: { id: true, code: true, pod: true } },
      physicalRecords: {
        orderBy: { version: "desc" },
        take: 1,
        include: { signedBy: { select: staffSelect } },
      },
      labReadings: {
        where: { voidedAt: null },
        orderBy: { enteredAt: "asc" },
        select: { id: true, test: true, value: true, enteredAt: true, enteredBy: { select: staffSelect } },
      },
      labEvents: {
        orderBy: { doneAt: "asc" },
        include: { doneBy: { select: staffSelect } },
      },

    },
  });
  if (!admission) throw new HttpError(404, "Admission not found.");

  const results = buildResultViews(admission.labReadings);
  const evaluation = evaluateLabs(results);
  const alert = buildAlert(evaluation, admission.urgency, results.length);
  const open = admission.closeAt === null;
  const hasResults = results.length > 0;
  const record = admission.physicalRecords[0];

  return {
    admission: {
      id: admission.id,
      urgency: admission.urgency,
      labStatus: admission.labStatus,
      radiologyStatus: admission.radiologyStatus,
      arrivalMode: admission.arrivalMode,
      arrivedAt: admission.arrivedAt,
      closedAt: admission.closeAt,
      readOnly: !open, // a closed visit can be read, never changed
      bay: admission.bay,
    },
    patient: {
      id: admission.patient.id,
      mrn: admission.patient.mrn,
      fullName: admission.patient.fullName,
      dateOfBirth: admission.patient.dateOfBirth,
      ageYears: ageYears(admission.patient.dateOfBirth),
      sex: admission.patient.sex,
    },
    // The card "Triage Clinical Context & Vitals Summary". The physical-exam

    // text (otherFindings) is NOT sent on purpose: the lab sees the doctor's
    // lab order (suggestedLabs) instead.
    triage: record
      ? {
          physicalVersion: record.version,
          signedAt: record.signedAt,
          signedBy: record.signedBy,
          chiefComplaint: record.chiefComplaint,
          onsetHoursAgo: record.onsetHoursAgo,
          symptoms: record.symptoms,
          painScore: record.painScore,
          painLocation: record.painLocation,
          redFlags: record.redFlags,
          vitals: {
            heartRate: record.heartRate,
            systolic: record.systolic,
            diastolic: record.diastolic,
            temperatureC: record.temperatureC,
            spo2: record.spo2,
            fio2Percent: record.fio2Percent,
            respiratoryRate: record.respiratoryRate,
          },
          suggestedLabs: record.suggestedLabs,
        }
      : null,
    results, // only the tests that have a value; the screen shows first / min / max / current as it wishes
    alert, // the red / orange card, or null
    // Which buttons make sense right now (the server still re-checks every click).
    actions: {
      canAddResults: open && admission.labStatus !== "DONE",
      canComplete: open && admission.labStatus !== "DONE" && hasResults,
      canReopen: open && admission.labStatus === "DONE",

      canDowngrade:
        open && URGENCY_RANK[admission.urgency] > 0 && hasResults && evaluation.level === "STANDARD",
      canForward: open && admission.radiologyStatus === "NOT_REQUESTED",
      canAssignBay: open,
    },
    events: admission.labEvents.map((event) => ({
      id: event.id,
      type: event.type,
      note: event.note,
      urgencyBefore: event.urgencyBefore,
      urgencyAfter: event.urgencyAfter,
      alertSnapshot: event.alertSnapshot,
      doneBy: event.doneBy,
      doneAt: event.doneAt,
    })),
  };
}

// ---------------------------------------------------------------- results (writes)

// Button "Save progress". Only the tests done so far; call it again later for the rest.
export async function saveResults(admissionId: string, inputs: ReadingInput[], staffId: string) {
  const outcome = await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    assertNotDone(admission.labStatus);
    const written = await appendReadings(tx, admissionId, inputs, staffId);
    await refreshFromResults(tx, admissionId, staffId);
    return written;
  });
  return { ...(await getAdmissionDetail(admissionId)), ...outcome };
}


// Button "Save results" (done). May carry the last values too.
export async function completeLab(admissionId: string, inputs: ReadingInput[] | undefined, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.labStatus === "DONE") {
      throw new HttpError(409, "The lab results are already marked done.");
    }
    if (inputs && inputs.length > 0) {
      await appendReadings(tx, admissionId, inputs, staffId);
    }
    const { results, evaluation, urgency } = await refreshFromResults(tx, admissionId, staffId);
    if (results.length === 0) {
      throw new HttpError(409, "Save at least one lab result before marking the lab done.");
    }
    await tx.admission.update({ where: { id: admissionId }, data: { labStatus: "DONE" } });
    await tx.labEvent.create({
      data: {
        admissionId,
        type: "COMPLETED",
        alertSnapshot: snapshotOf(buildAlert(evaluation, urgency, results.length)),
        doneById: staffId,
      },
    });
  });
  return getAdmissionDetail(admissionId);
}

// A finished lab is opened again (a mistake, or one more test was ordered).
export async function reopenLab(admissionId: string, reason: string, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.labStatus !== "DONE") {

      throw new HttpError(409, "Only finished lab results can be reopened.");
    }
    await tx.admission.update({ where: { id: admissionId }, data: { labStatus: "IN_PROGRESS" } });
    await tx.labEvent.create({
      data: { admissionId, type: "REOPENED", note: reason, doneById: staffId },
    });
  });
  return getAdmissionDetail(admissionId);
}

// A typo: the reading is kept but marked void, so first / min / max stay honest
// and the audit trail stays complete. Then type the right value as a new reading.
export async function voidReading(readingId: string, reason: string, staffId: string) {
  const admissionId = await prisma.$transaction(async (tx) => {
    const reading = await tx.labReading.findUnique({ where: { id: readingId } });
    if (!reading) throw new HttpError(404, "Reading not found.");
    if (reading.voidedAt) throw new HttpError(409, "This reading is already voided.");

    const admission = await getOpenAdmission(tx, reading.admissionId);
    if (admission.labStatus === "DONE") {
      throw new HttpError(409, "The lab results are marked done. Reopen them before voiding a value.");
    }

    await tx.labReading.update({
      where: { id: readingId },
      data: { voidedAt: new Date(), voidedById: staffId, voidReason: reason },
    });

    // Nothing left after the void: the lab has not really started.
    const remaining = await tx.labReading.count({
      where: { admissionId: reading.admissionId, voidedAt: null },
    });

    if (remaining === 0 && admission.labStatus === "IN_PROGRESS") {
      await tx.admission.update({ where: { id: admission.id }, data: { labStatus: "PENDING" } });
    }
    return reading.admissionId;
  });
  return getAdmissionDetail(admissionId);
}

// ---------------------------------------------------------------- decisions

// Button "Downgrade to Standard". Only when the labs really show nothing
// urgent: the lab can prove a case is NOT dangerous, but it can never hide a
// dangerous value.
export async function downgradeUrgency(admissionId: string, note: string | undefined, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.urgency === "STANDARD") {
      throw new HttpError(409, "This patient is already Standard.");
    }

    const { results, evaluation } = await loadResults(tx, admissionId);
    if (results.length === 0) {
      throw new HttpError(409, "Save at least one lab result first: with no results the lab cannot prove anything.");
    }
    if (evaluation.level !== "STANDARD") {
      throw new HttpError(
        409,
        "The lab results still show an urgent or critical value, so this patient cannot be downgraded.",
        evaluation.findings,
      );
    }


    await tx.admission.update({ where: { id: admissionId }, data: { urgency: "STANDARD" } });
    await tx.labEvent.create({
      data: {
        admissionId,
        type: "URGENCY_DOWNGRADED",
        note: cleanNote(note),
        urgencyBefore: admission.urgency,
        urgencyAfter: "STANDARD",
        alertSnapshot: snapshotOf(buildAlert(evaluation, admission.urgency, results.length)),
        doneById: staffId,
      },
    });
  });
  return getAdmissionDetail(admissionId);
}

// Button "Forward Urgent Alert to Radiology & Attending". Allowed at any time
// while the visit is open (even before all results are in: a critical patient
// should not wait for the slowest test). Radiology and the doctor read the
// saved alertSnapshot to see why.
export async function forwardToRadiology(admissionId: string, note: string | undefined, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.radiologyStatus !== "NOT_REQUESTED") {
      throw new HttpError(409, "Radiology was already requested for this visit.");
    }

    const { results, evaluation } = await loadResults(tx, admissionId);
    await tx.admission.update({ where: { id: admissionId }, data: { radiologyStatus: "PENDING" } });
    await tx.labEvent.create({
      data: {
        admissionId,

        type: "FORWARDED_TO_RADIOLOGY",
        note: cleanNote(note),
        alertSnapshot: snapshotOf(buildAlert(evaluation, admission.urgency, results.length)),
        doneById: staffId,
      },
    });
  });
  return getAdmissionDetail(admissionId);
}

// ---------------------------------------------------------------- bays (beds)

// A bay is a bed. The lab person decides where the patient lies while a long test runs.
export async function listBays() {
  const bays = await prisma.bay.findMany({
    orderBy: { code: "asc" },
    include: {
      admissions: {
        where: { closeAt: null },
        select: { id: true, urgency: true, patient: { select: { fullName: true, mrn: true } } },
      },
    },
  });

  return bays.map((bay) => {
    const occupant = bay.admissions[0] ?? null;
    return {
      id: bay.id,
      code: bay.code,
      pod: bay.pod,
      // Truth = is an open visit really in it (a stale flag from a closed visit must not lock a bed forever).
      status: occupant ? "OCCUPIED" : "FREE",

      occupant: occupant
        ? { admissionId: occupant.id, urgency: occupant.urgency, patient: occupant.patient }
        : null,
    };
  });
}

// bayId = a bay -> put (or move) the patient there. bayId = null -> empty the bay.
// Safe when two people click at the same moment: only one can take a free bay.
export async function assignBay(admissionId: string, bayId: string | null, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);

    if (bayId === null) {
      if (!admission.bayId) return; // already in no bay: nothing to do
      const old = await tx.bay.update({ where: { id: admission.bayId }, data: { status: "FREE" } });
      await tx.admission.update({ where: { id: admissionId }, data: { bayId: null } });
      await tx.labEvent.create({
        data: { admissionId, type: "BAY_RELEASED", note: `Left ${old.code}.`, doneById: staffId },
      });
      return;
    }

    if (admission.bayId === bayId) return; // already there: nothing to do

    const target = await tx.bay.findUnique({ where: { id: bayId } });
    if (!target) throw new HttpError(404, "Bay not found.");

    // Take the bay only if it is still FREE (one atomic statement = the lock).
    const taken = await tx.bay.updateMany({ where: { id: bayId, status: "FREE" }, data: { status: "OCCUPIED" } });
    if (taken.count === 0) {
      // The flag says occupied. Is a patient REALLY in it? If not, the flag is

      // stale (a closed visit left it behind) and we simply take the bed.
      const holder = await tx.admission.findFirst({
        where: { bayId, closeAt: null, id: { not: admissionId } },
        select: { id: true },
      });
      if (holder) throw new HttpError(409, `${target.code} is already occupied.`);
    }

    let note = `Assigned to ${target.code}.`;
    if (admission.bayId) {
      const old = await tx.bay.update({ where: { id: admission.bayId }, data: { status: "FREE" } });
      note = `Moved from ${old.code} to ${target.code}.`;
    }
    await tx.admission.update({ where: { id: admissionId }, data: { bayId } });
    await tx.labEvent.create({ data: { admissionId, type: "BAY_ASSIGNED", note, doneById: staffId } });
  });
  return getAdmissionDetail(admissionId);
}