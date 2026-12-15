// Everything the Doctor dashboard WRITES (reading is in doctor.queries.ts).
// Rules of this file (same spirit as lab and radiology):
//  - Every write is signed (who + when) and nothing is ever edited: a decision is
//    corrected by an amendment, a case is "released", never un-taken silently.
//  - Every write runs in ONE transaction, so a failure leaves nothing half-done.
//  - Only the doctor who holds the case can request radiology or decide.
//  - The decision is also a labelled example for the AI: what it said vs what
//    the doctor chose. The server works out "agreed" itself, never the client.
//  - Every write answers with the same picture the screen already knows
//    (getDoctorCase), so the screen simply redraws from the reply.
import type { Prisma } from "../../../generated/prisma/client.js";
import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import type { StoredDifferential } from "./doctor.ai.js";
import type { AmendInput, DecisionInput } from "./doctor.schemas.js";
import { getDoctorCase } from "./doctor.queries.js";

type Db = Prisma.TransactionClient;

// ---------------------------------------------------------------- guards

async function getOpenAdmission(tx: Db, admissionId: string) {
  const admission = await tx.admission.findUnique({ where: { id: admissionId } });
  if (!admission) throw new HttpError(404, "Admission not found.");
  if (admission.closeAt) throw new HttpError(409, "This visit is closed. It can no longer be changed.");
  return admission;
}

// Only the doctor who took the case may act on it.
function assertHolder(attendingId: string | null, doctorId: string) {
  if (attendingId === doctorId) return;
  if (attendingId === null) throw new HttpError(409, "Take the case first.", { code: "NOT_ATTENDING" });

  throw new HttpError(409, "Another doctor holds this case. Take it over first.", { code: "NOT_ATTENDING" });
}

// ---------------------------------------------------------------- take / release

// takeOver = false: only an unclaimed case can be taken (first click wins).
// takeOver = true: the doctor deliberately takes a case another doctor holds
// (shift change). It is signed and shows in the timeline.
export async function takeCase(admissionId: string, takeOver: boolean, doctorId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    if (admission.attendingId === doctorId) return; // already mine: nothing to do

    const holder = admission.attendingId
      ? await tx.staff.findUnique({ where: { id: admission.attendingId }, select: { fullName: true } })
      : null;
    if (admission.attendingId && !takeOver) {
      throw new HttpError(409, `${holder?.fullName ?? "Another doctor"} already holds this case.`, {
        code: "ALREADY_TAKEN",
        heldBy: holder?.fullName ?? null,
      });
    }

    // Only if nobody changed it since we looked (one atomic statement).
    const taken = await tx.admission.updateMany({
      where: { id: admissionId, closeAt: null, attendingId: admission.attendingId },
      data: { attendingId: doctorId, attendingAt: new Date() },
    });
    if (taken.count === 0) throw new HttpError(409, "The case was just taken by someone else. Reload the page.");

    await tx.doctorEvent.create({
      data: {

        admissionId,
        type: "CASE_TAKEN",
        note: holder ? `Took over from ${holder.fullName}.` : null,
        doneById: doctorId,
      },
    });
  });
  return getDoctorCase(admissionId, doctorId);
}

export async function releaseCase(admissionId: string, doctorId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    assertHolder(admission.attendingId, doctorId);
    await tx.admission.updateMany({
      where: { id: admissionId, closeAt: null, attendingId: doctorId },
      data: { attendingId: null, attendingAt: null },
    });
    await tx.doctorEvent.create({ data: { admissionId, type: "CASE_RELEASED", doneById: doctorId } });
  });
  return getDoctorCase(admissionId, doctorId);
}

// ---------------------------------------------------------------- request radiology

// The doctor asks radiology for an exam. Works when radiology was never requested,
// or was finished and another exam is needed. Radiology sees "Requested by Dr. X".
export async function requestRadiology(
  admissionId: string,
  input: { note?: string | undefined; exam?: Prisma.DoctorEventUncheckedCreateInput["exam"] | undefined },
  doctorId: string,
) {

  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    assertHolder(admission.attendingId, doctorId);
    if (admission.radiologyStatus === "PENDING" || admission.radiologyStatus === "IN_PROGRESS") {
      throw new HttpError(409, "Radiology is already requested for this visit.");
    }
    // Only if the status is still what we saw (two clicks at the same moment: one wins).
    const changed = await tx.admission.updateMany({
      where: { id: admissionId, closeAt: null, radiologyStatus: { in: ["NOT_REQUESTED", "DONE"] } },
      data: { radiologyStatus: "PENDING" },
    });
    if (changed.count === 0) throw new HttpError(409, "Radiology is already requested for this visit.");
    await tx.doctorEvent.create({
      data: {
        admissionId,
        type: "RADIOLOGY_REQUESTED",
        note: input.note ?? null,
        exam: input.exam ?? null,
        doneById: doctorId,
      },
    });
  });
  return getDoctorCase(admissionId, doctorId);
}

// ---------------------------------------------------------------- decision

// Approve / Edit / Close without diagnosis. Saves the decision, closes the visit
// and frees the bay, all or nothing. After this the visit is read-only everywhere.
export async function decide(admissionId: string, input: DecisionInput, doctorId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);

    assertHolder(admission.attendingId, doctorId);

    // Lab or radiology still working: closing the visit stops them. Ask first.
    const lab = admission.labStatus === "PENDING" || admission.labStatus === "IN_PROGRESS";
    const radiology = admission.radiologyStatus === "PENDING" || admission.radiologyStatus === "IN_PROGRESS";
    if ((lab || radiology) && !input.confirmPendingWork) {
      throw new HttpError(409, "Lab or radiology is still working on this visit. Closing it stops them.", {
        code: "WORK_PENDING",
        lab,
        radiology,
      });
    }

    let data: Prisma.DoctorDecisionUncheckedCreateInput;

    if (input.action === "CLOSE_WITHOUT_DIAGNOSIS") {
      data = {
        admissionId,
        kind: "CLOSED_WITHOUT_DIAGNOSIS",
        closeReason: input.reason,
        note: input.note ?? null,
        decidedById: doctorId,
      };
    } else {
      // The AI answer the doctor is looking at = the latest finished one.
      const latest = await tx.aiDiagnosis.findFirst({
        where: { admissionId, status: "DONE" },
        orderBy: { createdAt: "desc" },
      });
      const seenId = input.aiDiagnosisId ?? null;
      if (seenId && latest && seenId !== latest.id) {
        throw new HttpError(409, "The AI answer changed while you were reading. Review the new answer.", {

          code: "AI_CHANGED",
          latestAiDiagnosisId: latest.id,
        });
      }
      if (seenId && !latest) throw new HttpError(409, "That AI answer does not exist.", { code: "AI_CHANGED" });

      const differentials = (latest?.differentials as StoredDifferential[] | null | undefined) ?? null;
      const top = differentials?.[0] ?? null;
      if (input.action === "APPROVE" && !top) {
        throw new HttpError(409, "There is no AI answer to approve. Use Edit to enter your diagnosis.", { code: "NO_AI_ANSWER" });
      }

      const finalDisease = input.action === "APPROVE" ? top!.disease : input.finalDisease;
      const rank = differentials ? differentials.findIndex((entry) => entry.disease === finalDisease) + 1 : 0;
      data = {
        admissionId,
        kind: "DIAGNOSIS",
        finalDisease,
        finalOtherText: finalDisease === "OTHER" ? (input.otherText ?? null) : null,
        note: input.note ?? null,
        aiDiagnosisId: latest?.id ?? null,
        aiStage: latest?.stage ?? null,
        aiTopDisease: top?.disease ?? null,
        aiTopProbability: top?.probability ?? null,
        aiRankOfFinal: rank > 0 ? rank : null,
        agreed: top ? finalDisease === top.disease : null,
        decidedById: doctorId,
      };
    }

    // Closing is ONE atomic statement: two decisions at the same moment, only one wins.
    const closed = await tx.admission.updateMany({

      where: { id: admissionId, closeAt: null, attendingId: doctorId },
      data: { closeAt: new Date() },
    });
    if (closed.count === 0) throw new HttpError(409, "This visit was just closed or taken by someone else. Reload the page.");

    // The bay is free again. The visit keeps its bay name for the history.
    if (admission.bayId) await tx.bay.update({ where: { id: admission.bayId }, data: { status: "FREE" } });

    await tx.doctorDecision.create({ data });
  });
  return getDoctorCase(admissionId, doctorId);
}

// ---------------------------------------------------------------- amendment

// A signed correction of a diagnosis after the visit was closed. The decision
// itself is never changed; the newest amendment is the diagnosis that counts.
export async function amendDecision(decisionId: string, input: AmendInput, doctorId: string) {
  const decision = await prisma.doctorDecision.findUnique({ where: { id: decisionId } });
  if (!decision) throw new HttpError(404, "Decision not found.");
  if (decision.kind !== "DIAGNOSIS") {
    throw new HttpError(409, "A visit closed without a diagnosis has nothing to amend.");
  }
  await prisma.doctorAmendment.create({
    data: {
      decisionId,
      finalDisease: input.finalDisease,
      finalOtherText: input.finalDisease === "OTHER" ? (input.otherText ?? null) : null,
      reason: input.reason,
      amendedById: doctorId,
    },
  });

  return getDoctorCase(decision.admissionId, doctorId);
}
// ---------------------------------------------------------------- run the AI again

// Puts a PENDING row in place; the AI worker (src/module/ai/worker.ts) picks it up within a
// few seconds and fills it in. This writes no answer: only the worker does that.
export async function rerunAi(admissionId: string, doctorId: string) {
  await prisma.$transaction(async (tx) => {
    const admission = await getOpenAdmission(tx, admissionId);
    const hasExam = await tx.physicalRecord.count({ where: { admissionId } });
    if (!hasExam) throw new HttpError(409, "The nurse has not saved the exam yet: the AI has nothing to read.");
    const running = await tx.aiDiagnosis.count({ where: { admissionId, status: "PENDING" } });
    if (running) throw new HttpError(409, "The AI is already working on this visit.", { code: "AI_RUNNING" });
    const stage =
      admission.radiologyStatus === "DONE" || (admission.labStatus === "DONE" && admission.radiologyStatus === "NOT_REQUESTED")
        ? "FINAL"
        : admission.labStatus === "DONE"
          ? "LAB"
          : "PHYSICAL";
    await tx.aiDiagnosis.create({ data: { admissionId, stage, status: "PENDING" } });
  });
  return getDoctorCase(admissionId, doctorId);
}
