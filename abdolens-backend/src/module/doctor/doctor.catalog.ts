// Small fixed tables of the Doctor dashboard: the disease names, the "High / Low"
// tags of the vitals, BMI and blood-pressure helpers. ONE place, so every screen
// agrees. The ranges are working defaults for an adult (like the lab limits):
// they only colour a number, they never change a patient's urgency.
import type { CloseReason, Disease } from "../../../generated/prisma/enums.js";

export type DiseaseInfo = { label: string; core: boolean };

// Order = order of the dropdown. The first two are the course's core diseases.
export const DISEASE_CATALOG: Record<Disease, DiseaseInfo> = {
  CHOLECYSTITIS: { label: "Acute cholecystitis", core: true },
  PANCREATITIS: { label: "Acute pancreatitis", core: true },
  APPENDICITIS: { label: "Acute appendicitis", core: false },
  DIVERTICULITIS: { label: "Acute diverticulitis", core: false },
  OTHER: { label: "Other / not in this list", core: false },
};

export const DISEASE_ORDER = Object.keys(DISEASE_CATALOG) as Disease[];
export const DISEASE_LIST = DISEASE_ORDER.map((disease) => ({ disease, ...DISEASE_CATALOG[disease] }));
export const diseaseLabel = (disease: Disease) => DISEASE_CATALOG[disease].label;

// ---------------------------------------------------------------- vitals

export type VitalFlag = "LOW" | "HIGH" | null;

function outside(value: number | null | undefined, low: number | null, high: number | null): VitalFlag {
  if (value === null || value === undefined) return null;
  if (high !== null && value > high) return "HIGH";
  if (low !== null && value < low) return "LOW";
  return null;
}

// Normal adult ranges. null = no limit on that side.
export const heartRateFlag = (bpm: number | null | undefined) => outside(bpm, 60, 100);
export const temperatureFlag = (celsius: number | null | undefined) =>
  celsius === null || celsius === undefined ? null : celsius >= 38 ? "HIGH" : celsius < 36 ? "LOW" : null;
export const spo2Flag = (percent: number | null | undefined) => outside(percent, 95, null);
export const respiratoryRateFlag = (perMinute: number | null | undefined) => outside(perMinute, 12, 20);

export function bloodPressureFlag(systolic: number | null | undefined, diastolic: number | null | undefined): VitalFlag {
  if ((systolic !== null && systolic !== undefined && systolic > 140) || (diastolic !== null && diastolic !== undefined && diastolic > 90)) {
    return "HIGH";
  }
  if ((systolic !== null && systolic !== undefined && systolic < 90) || (diastolic !== null && diastolic !== undefined && diastolic < 60)) {
    return "LOW";
  }
  return null;
}

// Mean arterial pressure = (systolic + 2 x diastolic) / 3
export function meanArterialPressure(systolic: number | null, diastolic: number | null): number | null {
  if (systolic === null || diastolic === null) return null;
  return Math.round((systolic + 2 * diastolic) / 3);
}

export function bmiCategory(bmi: number | null): "Underweight" | "Normal" | "Overweight" | "Obese" | null {
  if (bmi === null) return null;
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Normal";
  if (bmi < 30) return "Overweight";
  return "Obese";
}

// FiO2 21 = the air in the room.
export function oxygenLabel(fio2Percent: number | null): string | null {
  if (fio2Percent === null) return null;
  return fio2Percent <= 21 ? "Room air" : `${fio2Percent}% oxygen`;
}

// ---------------------------------------------------------------- dates

export function ageYears(dateOfBirth: Date, now = new Date()): number {
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthGap = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (monthGap < 0 || (monthGap === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

// The calendar day of a moment, on the hospital's clock (not the server's).
export function dayParts(moment: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(moment);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: pick("year"), month: pick("month"), day: pick("day") };
}

export const monthName = (month: number) =>
  new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1, 1)));

// ---------------------------------------------------------------- closing without a diagnosis

export const CLOSE_REASON_LABEL: Record<CloseReason, string> = {
  LEFT_BEFORE_SEEN: "Left before being seen",
  TRANSFERRED: "Transferred to another hospital",
  ENTERED_IN_ERROR: "Entered by mistake",
  OTHER: "Other reason",
};
export const CLOSE_REASON_LIST = (Object.keys(CLOSE_REASON_LABEL) as CloseReason[]).map((reason) => ({
  reason,
  label: CLOSE_REASON_LABEL[reason],
}));