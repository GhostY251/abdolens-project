// Everything the Radiology dashboard WRITES (reading is in radiology.queries.ts).
// Rules of this file (same spirit as the lab):
//  - Every write is signed (who + when). A signed report is never edited: a
//    correction is an ADDENDUM, a report written in error is VOIDED (kept, marked).
//  - Every write runs in ONE transaction, so a failure leaves nothing half-done.
//  - Urgency only goes UP automatically (a signed Abnormal / Critical conclusion).
//    It goes DOWN only when the radiologist presses "Downgrade to Standard"
//    (signed) and neither the reports nor the labs show anything urgent.
//  - Every write answers with the same picture the screen already knows
//    (getAdmissionDetail), so the screen simply redraws from the reply.
import type { Prisma } from "../../../generated/prisma/client.js";
import type { RadiologyConclusion, StepStatus, UrgencyLevel } from "../../../generated/prisma/enums.js";
import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import { buildResultViews } from "../lab/lab.results.js";
import { evaluateLabs } from "../lab/labRulesEngine.js";
import { URGENCY_RANK } from "../nurse/nurse.constants.js";
import { CONCLUSION_CATALOG, examLabel } from "./radiology.catalog.js";
import { getAdmissionDetail } from "./radiology.queries.js";
import { missingForSigning, staffSelect } from "./radiology.reports.js";
import { evaluateRadiology, type SignedReport } from "./radiology.rules.js";
import type { CreateReportInput, ReportFields, SignReportInput, UpdateReportInput } from "./radiology.schemas.js";

type Db = Prisma.TransactionClient;

const cleanNote = (note: string | undefined) => (note && note.length > 0 ? note : undefined);

// ---------------------------------------------------------------- guards

async function getOpenAdmission(tx: Db, admissionId: string) {
  const admission = await tx.admission.findUnique({ where: { id: admissionId } });
  if (!admission) throw new HttpError(404, "Admission not found.");
  if (admission.closeAt) {
    throw new HttpError(409, "This visit is closed. Radiology data can no longer be changed.");
  }
  return admission;
}

// Reports can only be added, edited, signed or voided while radiology is requested and not done.
function assertWorkable(status: StepStatus) {
  if (status === "NOT_REQUESTED") throw new HttpError(409, "Radiology was not requested for this visit.");
  if (status === "DONE") throw new HttpError(409, "The radiology work is marked done. Reopen it first.");
}

// ---------------------------------------------------------------- helpers

// Signed reports that count for the urgency (signed, not voided).
async function loadSigned(db: Db, admissionId: string): Promise<SignedReport[]> {
  const rows = await db.radiologyReport.findMany({
    where: { admissionId, status: "SIGNED", voidedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, exam: true, conclusion: true, impression: true },
  });
  return rows.flatMap((row) =>
    row.conclusion ? [{ id: row.id, exam: row.exam, conclusion: row.conclusion, impression: row.impression }] : [],
  );
}

// What the LABS say, as one level. Used only to decide whether a downgrade is
// allowed; the values themselves are never sent to the radiologist.
async function labLevel(db: Db, admissionId: string): Promise<UrgencyLevel> {
  const rows = await db.labReading.findMany({
    where: { admissionId, voidedAt: null },
    orderBy: { enteredAt: "asc" },
    select: { id: true, test: true, value: true, enteredAt: true, enteredBy: { select: staffSelect } },
  });
  return evaluateLabs(buildResultViews(rows)).level;
}

// undefined = leave the box as it is, null = empty it.
function dataFrom(fields: ReportFields): Prisma.RadiologyReportUncheckedUpdateManyInput {
  const data: Prisma.RadiologyReportUncheckedUpdateManyInput = {};
  if (fields.exam !== undefined) data.exam = fields.exam;
  if (fields.technique !== undefined) data.technique = fields.technique;
  if (fields.findings !== undefined) data.findings = fields.findings;
  if (fields.impression !== undefined) data.impression = fields.impression;
  if (fields.conclusion !== undefined) data.conclusion = fields.conclusion;
  return data;
}

// Signs a DRAFT inside a transaction: applies the last edits, checks it is
// complete, signs it, and raises the urgency if the conclusion asks for it.
async function signInTx(tx: Db, reportId: string, fields: ReportFields, staffId: string): Promise<string> {
  const report = await tx.radiologyReport.findUnique({ where: { id: reportId } });
  if (!report) throw new HttpError(404, "Report not found.");
  if (report.voidedAt) throw new HttpError(409, "This report was voided.");
  const admission = await getOpenAdmission(tx, report.admissionId);
  assertWorkable(admission.radiologyStatus);
  if (report.status === "SIGNED") throw new HttpError(409, "This report is already signed.");

  const merged = {
    exam: fields.exam ?? report.exam,
    findings: fields.findings !== undefined ? fields.findings : report.findings,
    impression: fields.impression !== undefined ? fields.impression : report.impression,
    conclusion: fields.conclusion !== undefined ? fields.conclusion : report.conclusion,
  };
  const missing = missingForSigning(merged);
  const conclusion: RadiologyConclusion | null = merged.conclusion;
  if (missing.length > 0 || !conclusion) {
    throw new HttpError(
      400,
      "A report needs findings, an impression and a conclusion before it can be signed.",
      missing.map((field) => ({ field, message: "Required to sign the report." })),
    );
  }

  // One atomic statement: only a draft that is still a draft can be signed.
  const signed = await tx.radiologyReport.updateMany({
    where: { id: reportId, status: "DRAFT", voidedAt: null },
    data: { ...dataFrom(fields), status: "SIGNED", signedById: staffId, signedAt: new Date() },
  });
  if (signed.count === 0) throw new HttpError(409, "This report was just signed or voided by someone else.");

  const what = `${examLabel(merged.exam)}: ${CONCLUSION_CATALOG[conclusion].label}.`;
  await tx.radiologyEvent.create({
    data: { admissionId: admission.id, type: "REPORT_SIGNED", reportId, note: what, doneById: staffId },
  });

  // Raise only, never lower.
  const evaluation = evaluateRadiology(await loadSigned(tx, admission.id));
  if (URGENCY_RANK[evaluation.level] > URGENCY_RANK[admission.urgency]) {
    await tx.admission.update({ where: { id: admission.id }, data: { urgency: evaluation.level } });
    await tx.radiologyEvent.create({
      data: {
        admissionId: admission.id,
        type: "URGENCY_RAISED",
        reportId,
        note: `${what} The conclusion raised the urgency automatically.`,
        urgencyBefore: admission.urgency,
        urgencyAfter: evaluation.level,
        doneById: staffId,
      },
    });
  }
  return admission.id;
}

// Marks radiology done. Needs at least one signed report and no draft left.
async function finishInTx(tx: Db, admissionId: string, note: string | undefined, staffId: string) {
  const drafts = await tx.radiologyReport.findMany({
    where: { admissionId, status: "DRAFT", voidedAt: null },
    select: { id: true, exam: true },
  });
  if (drafts.length > 0) {
    throw new HttpError(
      409,
      "Sign or void the draft reports first.",
      drafts.map((draft) => ({ reportId: draft.id, exam: draft.exam, examLabel: examLabel(draft.exam) })),
    );
  }
  const signed = await tx.radiologyReport.count({ where: { admissionId, status: "SIGNED", voidedAt: null } });
  if (signed === 0) throw new HttpError(409, "Sign at least one report before marking radiology done.");

  await tx.admission.update({ where: { id: admissionId }, data: { radiologyStatus: "DONE" } });
  await tx.radiologyEvent.create({
    data: { admissionId, type: "COMPLETED", note: cleanNote(note), doneById: staffId },
  });
}

// "Sign & finish": refuse BEFORE signing anything if another draft is still open.
async function assertNoOtherDraft(tx: Db, admissionId: string, exceptReportId: string | null) {
  const others = await tx.radiologyReport.findMany({
    where: { admissionId, status: "DRAFT", voidedAt: null, ...(exceptReportId ? { id: { not: exceptReportId } } : {}) },
    select: { id: true, exam: true },
  });
  if (others.length > 0) {
    throw new HttpError(
      409,
      "Another report is still a draft. Sign or void it before finishing radiology.",
      others.map((draft) => ({ reportId: draft.id, exam: draft.exam, examLabel: examLabel(draft.exam) })),
    );
  }
}

// ---------------------------------------------------------------- reports (writes)

// Button "Save draft" on a NEW exam. Sign / finish in the same call if asked.
export async function createReport(admissionId: string, input: CreateReportInput, staffId: string) {
  const reportId = await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    assertWorkable(admission.radiologyStatus);
    const wantsSign = input.sign || input.finish;
    if (input.finish) await assertNoOtherDraft(tx, admissionId, null);

    const report = await tx.radiologyReport.create({
      data: {
        admissionId,
        exam: input.exam,
        technique: input.technique ?? null,
        findings: input.findings ?? null,
        impression: input.impression ?? null,
        conclusion: input.conclusion ?? null,
        createdById: staffId,
      },
    });
    if (admission.radiologyStatus === "PENDING") {
      await tx.admission.update({ where: { id: admissionId }, data: { radiologyStatus: "IN_PROGRESS" } });
    }
    if (wantsSign) await signInTx(tx, report.id, {}, staffId);
    if (input.finish) await finishInTx(tx, admissionId, undefined, staffId);
    return report.id;
  });
  return { ...(await getAdmissionDetail(admissionId)), reportId };
}

// Button "Save draft" on an existing draft: only what changed is sent.
export async function updateReport(reportId: string, input: UpdateReportInput, staffId: string) {
  const admissionId = await prisma.$transaction(async (tx) => {
    const report = await tx.radiologyReport.findUnique({ where: { id: reportId } });
    if (!report) throw new HttpError(404, "Report not found.");
    if (report.voidedAt) throw new HttpError(409, "This report was voided.");
    const admission = await getOpenAdmission(tx, report.admissionId);
    if (report.status === "SIGNED") {
      throw new HttpError(409, "A signed report cannot be edited. Add an addendum instead.");
    }
    assertWorkable(admission.radiologyStatus);

    const { sign, finish, ...fields } = input;
    if (finish) await assertNoOtherDraft(tx, admission.id, reportId);

    if (sign || finish) {
      // Signing applies the same edits itself, in the same atomic step.
      await signInTx(tx, reportId, fields, staffId);
      if (finish) await finishInTx(tx, admission.id, undefined, staffId);
    } else {
      const changed = await tx.radiologyReport.updateMany({
        where: { id: reportId, status: "DRAFT", voidedAt: null },
        data: dataFrom(fields),
      });
      if (changed.count === 0) throw new HttpError(409, "This report was just signed or voided by someone else.");
    }
    return admission.id;
  });
  return getAdmissionDetail(admissionId);
}

// Button "Sign report" (or "Sign & Send to Diagnosis" with finish = true).
export async function signReport(reportId: string, input: SignReportInput, staffId: string) {
  const admissionId = await prisma.$transaction(async (tx) => {
    const report = await tx.radiologyReport.findUnique({ where: { id: reportId } });
    if (!report) throw new HttpError(404, "Report not found.");
    const { finish, ...fields } = input;
    if (finish) await assertNoOtherDraft(tx, report.admissionId, reportId);
    const id = await signInTx(tx, reportId, fields, staffId);
    if (finish) await finishInTx(tx, id, undefined, staffId);
    return id;
  });
  return getAdmissionDetail(admissionId);
}

// A signed report is never edited. A correction or addition is signed and appended.
export async function addAddendum(reportId: string, text: string, staffId: string) {
  const admissionId = await prisma.$transaction(async (tx) => {
    const report = await tx.radiologyReport.findUnique({ where: { id: reportId } });
    if (!report) throw new HttpError(404, "Report not found.");
    if (report.voidedAt) throw new HttpError(409, "This report was voided.");
    const admission = await getOpenAdmission(tx, report.admissionId);
    if (report.status !== "SIGNED") {
      throw new HttpError(409, "Only a signed report takes an addendum. Edit the draft instead.");
    }
    await tx.radiologyAddendum.create({ data: { reportId, text, addedById: staffId } });
    await tx.radiologyEvent.create({
      data: { admissionId: admission.id, type: "ADDENDUM_ADDED", reportId, doneById: staffId },
    });
    return admission.id;
  });
  return getAdmissionDetail(admissionId);
}

// A report written in error (wrong patient, wrong exam): kept but marked void.
// Voiding never lowers the urgency by itself.
export async function voidReport(reportId: string, reason: string, staffId: string) {
  const admissionId = await prisma.$transaction(async (tx) => {
    const report = await tx.radiologyReport.findUnique({ where: { id: reportId } });
    if (!report) throw new HttpError(404, "Report not found.");
    if (report.voidedAt) throw new HttpError(409, "This report is already voided.");
    const admission = await getOpenAdmission(tx, report.admissionId);
    assertWorkable(admission.radiologyStatus);

    const voided = await tx.radiologyReport.updateMany({
      where: { id: reportId, voidedAt: null },
      data: { voidedAt: new Date(), voidedById: staffId, voidReason: reason },
    });
    if (voided.count === 0) throw new HttpError(409, "This report is already voided.");
    await tx.radiologyEvent.create({
      data: { admissionId: admission.id, type: "REPORT_VOIDED", reportId, note: reason, doneById: staffId },
    });

    // Nothing left after the void: radiology has not really started.
    const remaining = await tx.radiologyReport.count({ where: { admissionId: admission.id, voidedAt: null } });
    if (remaining === 0 && admission.radiologyStatus === "IN_PROGRESS") {
      await tx.admission.update({ where: { id: admission.id }, data: { radiologyStatus: "PENDING" } });
    }
    return admission.id;
  });
  return getAdmissionDetail(admissionId);
}

// ---------------------------------------------------------------- decisions

// Button "Radiology done" (the patient goes on to the doctor's diagnosis).
export async function completeRadiology(admissionId: string, note: string | undefined, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.radiologyStatus === "DONE") throw new HttpError(409, "Radiology is already marked done.");
    if (admission.radiologyStatus === "NOT_REQUESTED") throw new HttpError(409, "Radiology was not requested for this visit.");
    await finishInTx(tx, admissionId, note, staffId);
  });
  return getAdmissionDetail(admissionId);
}

// Finished radiology is opened again (a mistake, or one more exam is needed).
export async function reopenRadiology(admissionId: string, reason: string, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.radiologyStatus !== "DONE") {
      throw new HttpError(409, "Only finished radiology can be reopened.");
    }
    await tx.admission.update({ where: { id: admissionId }, data: { radiologyStatus: "IN_PROGRESS" } });
    await tx.radiologyEvent.create({ data: { admissionId, type: "REOPENED", note: reason, doneById: staffId } });
  });
  return getAdmissionDetail(admissionId);
}

// Radiology was asked by mistake and nothing was started: give the request back.
// (The lab can forward again, or the doctor can request again.)
export async function cancelRequest(admissionId: string, reason: string, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.radiologyStatus === "NOT_REQUESTED") throw new HttpError(409, "Radiology was not requested for this visit.");
    if (admission.radiologyStatus === "DONE") throw new HttpError(409, "Radiology is already done. Reopen it instead.");
    const reports = await tx.radiologyReport.count({ where: { admissionId, voidedAt: null } });
    if (reports > 0) throw new HttpError(409, "A report was already started. Void it first.");

    await tx.admission.update({ where: { id: admissionId }, data: { radiologyStatus: "NOT_REQUESTED" } });
    await tx.radiologyEvent.create({ data: { admissionId, type: "REQUEST_CANCELLED", note: reason, doneById: staffId } });
  });
  return getAdmissionDetail(admissionId);
}

// Button "Downgrade to Standard": the ONE allowed drop of the radiology phase.
// Only when the signed reports are all Normal AND the labs show nothing urgent.
// The refusal about the labs says so without showing any lab value.
export async function downgradeUrgency(admissionId: string, note: string | undefined, staffId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.urgency === "STANDARD") throw new HttpError(409, "This patient is already Standard.");

    const signed = await loadSigned(tx, admissionId);
    if (signed.length === 0) {
      throw new HttpError(409, "Sign at least one report first: with no signed report radiology cannot prove anything.");
    }
    const evaluation = evaluateRadiology(signed);
    if (evaluation.level !== "STANDARD") {
      throw new HttpError(
        409,
        "A signed report still shows an acute or critical finding, so this patient cannot be downgraded.",
        evaluation.findings,
      );
    }
    if ((await labLevel(tx, admissionId)) !== "STANDARD") {
      throw new HttpError(409, "The lab results still show an urgent or critical value, so this patient cannot be downgraded.");
    }

    await tx.admission.update({ where: { id: admissionId }, data: { urgency: "STANDARD" } });
    await tx.radiologyEvent.create({
      data: {
        admissionId,
        type: "URGENCY_DOWNGRADED",
        note: cleanNote(note),
        urgencyBefore: admission.urgency,
        urgencyAfter: "STANDARD",
        doneById: staffId,
      },
    });
  });
  return getAdmissionDetail(admissionId);
}