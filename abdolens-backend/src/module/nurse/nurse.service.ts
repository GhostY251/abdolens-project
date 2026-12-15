
import { prisma } from "../../lib/prisma.js";
import { mostSevere } from "./nurse.constants.js";
import type { SavePhysicalInput } from "./nurse.schemas.js";
import { runRules } from "./rulesEngine.js";

// ------------------------------------------------------------------
// MRN generation: "P-" + a zero-padded number from a DB sequence.
// A sequence guarantees two nurses saving at the exact same moment can
// never get the same number, which a simple COUNT(*) + 1 could not.
// ------------------------------------------------------------------
async function nextMrn(): Promise<string> {
  const rows = await prisma.$queryRaw<{ nextval: bigint }[]>`
    SELECT nextval('patient_mrn_seq') AS nextval
  `;
  const n = rows[0]!.nextval;
  return `P-${n.toString().padStart(6, "0")}`;
}

// ------------------------------------------------------------------
// Does this patient already exist? Checked in this exact order, per
// PROJECT-MEMORY.md 7.1 decision #4: MRN, then national ID, then an
// exact name + date-of-birth match. A name+DOB hit is never auto-merged —
// it only comes back as a "possible match" for the nurse to confirm.
// ------------------------------------------------------------------
async function findPossibleMatch(input: SavePhysicalInput) {
  if (input.nationalId) {
    const byNationalId = await prisma.patient.findUnique({ where: { nationalId: input.nationalId } });
    if (byNationalId) return { patient: byNationalId, certain: true };
  }

  const byNameAndDob = await prisma.patient.findFirst({
    where: {
      dateOfBirth: input.dateOfBirth,
      fullName: { equals: input.fullName, mode: "insensitive" },
    },
  });
  if (byNameAndDob) return { patient: byNameAndDob, certain: false };

  return null;
}

type SaveResult = {
  status: "saved";
  patient: { id: string; mrn: string; fullName: string };
  admissionId: string;
  physicalRecordId: string;
  urgency: string;
};

type PossibleMatchResult = {
  status: "possible_match";
  candidate: { id: string; mrn: string; fullName: string; dateOfBirth: Date };
};

// One atomic action: find-or-create the Patient, open or reuse today's
// Admission, write a new PhysicalRecord, and record the NURSE + RULES
// triage assessments. Nothing is written to the database before this
// function decides to commit — a "possible match" response writes nothing.
export async function savePhysical(
  input: SavePhysicalInput,
  signedById: string,
): Promise<SaveResult | PossibleMatchResult> {
  let patientId = input.confirmedPatientId;

  if (!patientId) {
    const match = await findPossibleMatch(input);
    if (match) {
      // A national-ID match is certain enough to use directly — no need to
      // interrupt the nurse for something the system can already confirm.
      if (match.certain) {
        patientId = match.patient.id;
      } else {
        // Name+DOB only: hand it back to the nurse instead of guessing.
        return {
          status: "possible_match",
          candidate: {
            id: match.patient.id,
            mrn: match.patient.mrn,
            fullName: match.patient.fullName,
            dateOfBirth: match.patient.dateOfBirth,
          },
        };
      }
    }
  }

  const rules = runRules(input);
  const bmi =
    input.heightInches && input.weightLbs
      ? Number(((input.weightLbs / (input.heightInches * input.heightInches)) * 703).toFixed(1))
      : undefined;

  const result = await prisma.$transaction(async (tx) => {
    const patient = patientId
      ? await tx.patient.findUniqueOrThrow({ where: { id: patientId } })
      : await tx.patient.create({
          data: {
            mrn: await nextMrn(),
            nationalId: input.nationalId,
            fullName: input.fullName,
            dateOfBirth: input.dateOfBirth,
            sex: input.sex,
          },
        });

    for (const allergy of input.allergies) {
      await tx.patientAllergy.create({
        data: {
          patientId: patient.id,
          substance: allergy.substance,
          reaction: allergy.reaction,
          severity: allergy.severity,
          recordedById: signedById,
        },
      });
    }

    // One open visit (cycle) per patient at a time. A visit stays open —
    // and every new physical/lab/radiology save belongs to it — until a
    // doctor approves or edits the AI's final diagnosis, which fills in
    // closedAt. No time window involved: a correction 20 minutes later and
    // a correction 20 hours later both reuse the same open admission.
    let admission = await tx.admission.findFirst({
      where: { patientId: patient.id, closeAt: null },
      orderBy: { arrivedAt: "desc" },
    });

    if (!admission) {
      admission = await tx.admission.create({
        data: {
          patientId: patient.id,
          arrivalMode: input.arrivalMode,
        },
      });
    }

    const previousVersion = await tx.physicalRecord.findFirst({
      where: { admissionId: admission.id },
      orderBy: { version: "desc" },
    });
    const version = (previousVersion?.version ?? 0) + 1;

    const physicalRecord = await tx.physicalRecord.create({
      data: {
        admissionId: admission.id,
        version,
        chiefComplaint: input.chiefComplaint,
        onsetHoursAgo: input.onsetHoursAgo,
        symptoms: input.symptoms,
        painScore: input.painScore,
        painLocation: input.painLocation,
        redFlags: input.redFlags,
        otherFindings: input.otherFindings,
        suggestedLabs: input.suggestedLabs,
        heartRate: input.heartRate,
        systolic: input.systolic,
        diastolic: input.diastolic,
        temperatureC: input.temperatureC,
        spo2: input.spo2,
        fio2Percent: input.fio2Percent,
        respiratoryRate: input.respiratoryRate,
        heightInches: input.heightInches,
        weightLbs: input.weightLbs,
        bmi,
        signedById,
      },
    });

    await tx.triageAssessment.create({
      data: {
        physicalRecordId: physicalRecord.id,
        source: "RULES",
        status: "DONE",
        level: rules.level,
        reasons: rules.reasons,
        note: "Automatic threshold check.",
      },
    });

    if (input.nurseUrgency) {
      await tx.triageAssessment.create({
        data: {
          physicalRecordId: physicalRecord.id,
          source: "NURSE",
          status: "DONE",
          level: input.nurseUrgency,
          note: input.nurseNote,
          createdById: signedById,
        },
      });
    }

    // AI assessment is queued here, not run here. A worker (built later)
    // picks up PENDING rows and fills in level/reasons/note after Save
    // has already finished — the nurse never waits on it.
    await tx.triageAssessment.create({
      data: {
        physicalRecordId: physicalRecord.id,
        source: "AI",
        status: "PENDING",
      },
    });

    const combinedLevel = input.nurseUrgency ? mostSevere(rules.level, input.nurseUrgency) : rules.level;

    const updatedAdmission = await tx.admission.update({
      where: { id: admission.id },
      data: { urgency: mostSevere(admission.urgency, combinedLevel) },
    });

    return { patient, admission: updatedAdmission, physicalRecord };
  });

  return {
    status: "saved",
    patient: { id: result.patient.id, mrn: result.patient.mrn, fullName: result.patient.fullName },
    admissionId: result.admission.id,
    physicalRecordId: result.physicalRecord.id,
    urgency: result.admission.urgency,
  };
}

