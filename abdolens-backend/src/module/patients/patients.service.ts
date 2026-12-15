import { HttpError } from "../../lib/httpError.js";
import { prisma } from "../../lib/prisma.js";
import { buildResultViews } from "../lab/lab.results.js";
import { reportInclude, toReportView } from "../radiology/radiology.reports.js";

// Used by Lab, Radiology and Doctor to look a patient up (the "possible
// match" popup check lives inside nurse.service.ts, not here — this is for
// a department manually finding a patient's record).
export async function searchPatients(query: { fullName?: string; dateOfBirth?: Date; mrn?: string; nationalId?: string }) {
  if (query.mrn) {
    const byMrn = await prisma.patient.findUnique({ where: { mrn: query.mrn } });
    return byMrn ? [byMrn] : [];
  }
  if (query.nationalId) {
    const byNationalId = await prisma.patient.findUnique({ where: { nationalId: query.nationalId } });
    return byNationalId ? [byNationalId] : [];
  }
  if (query.fullName) {
    return prisma.patient.findMany({
      where: {
        fullName: { contains: query.fullName, mode: "insensitive" },
        ...(query.dateOfBirth ? { dateOfBirth: query.dateOfBirth } : {}),
      },
      take: 20,
    });
  }
  throw new HttpError(400, "Provide at least one of: mrn, nationalId, fullName.");
}

// A patient's visit history, newest first: physical / lab / radiology
// grouped by visit (admission). Used by Lab, Radiology and Doctor.
// Each visit carries labResults (first / min / max / current per test that
// was done), labEvents (the signed lab decisions), radiologyReports (the SIGNED
// reports with their addenda) and radiologyEvents (the signed radiology decisions).
export async function getPatientHistory(patientId: string) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    include: { allergies: { where: { removedAt: null } } },
  });
  if (!patient) {
    throw new HttpError(404, "Patient not found.");
  }

  const admissions = await prisma.admission.findMany({
    where: { patientId },
    orderBy: { arrivedAt: "desc" },
    include: {
      bay: true,
      physicalRecords: {
        orderBy: { version: "desc" },
        include: { assessments: true, signedBy: { select: { fullName: true, staffCode: true } } },
      },
      labReadings: {
        where: { voidedAt: null },
        orderBy: { enteredAt: "asc" },
        select: {
          id: true,
          test: true,
          value: true,
          enteredAt: true,
          enteredBy: { select: { fullName: true, staffCode: true } },
        },
      },
      labEvents: {
        orderBy: { doneAt: "asc" },
        include: { doneBy: { select: { fullName: true, staffCode: true } } },
      },
      // Drafts are work in progress and voided reports were written in error: neither is shown.
      radiologyReports: {
        where: { status: "SIGNED", voidedAt: null },
        orderBy: { createdAt: "asc" },
        include: reportInclude,
      },
      radiologyEvents: {
        orderBy: { doneAt: "asc" },
        include: { doneBy: { select: { fullName: true, staffCode: true } } },
      },
    },
  });

  return {
    patient,
    // The raw readings are replaced by the per-test summary (labResults),
    // and the raw reports by the same view the radiology screen uses.
    admissions: admissions.map(({ labReadings, radiologyReports, ...admission }) => ({
      ...admission,
      labResults: buildResultViews(labReadings),
      radiologyReports: radiologyReports.map(toReportView),
    })),
  };
}

// The shared queue: most severe first, then oldest-first within the same
// level. Used by Lab, Radiology and Doctor — not the nurse, who only submits.
export async function getQueue() {
  return prisma.admission.findMany({
    where: { labStatus: { not: "DONE" } },
    orderBy: [{ urgency: "desc" }, { arrivedAt: "asc" }],
    include: {
      patient: { select: { id: true, mrn: true, fullName: true, dateOfBirth: true } },
      bay: true,
      physicalRecords: { orderBy: { version: "desc" }, take: 1 },
    },
  });
}