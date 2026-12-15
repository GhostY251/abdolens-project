// Turns the raw readings of ONE visit into what the screens need: for each
// test that has at least one reading -> first / min / max / current.
//   first   = the earliest reading        (dataset column  <test>_first)
//   min/max = the lowest / highest reading (dataset columns <test>_min / <test>_max)
//   current = the latest reading
// They are worked out every time from the saved readings, never stored.
// Voided readings must be filtered out BEFORE calling this (voidedAt: null).
import type { LabTest } from "../../../generated/prisma/enums.js";
import { LAB_CATALOG, LAB_TEST_ORDER, type LabCategory, type LabTestInfo } from "./lab.catalog.js";

export type StaffName = { fullName: string; staffCode: string };

// What the database query must return for every reading.
export type ReadingRow = {
  id: string;
  test: LabTest;
  value: number;
  enteredAt: Date;
  enteredBy: StaffName;
};

export type ValueFlag =
  | "NORMAL"
  | "LOW"
  | "HIGH"
  | "URGENT_LOW"
  | "URGENT_HIGH"
  | "CRITICAL_LOW"
  | "CRITICAL_HIGH";

// How one value compares to the limits of its test (for the colour on screen).
export function flagFor(info: LabTestInfo, value: number): ValueFlag {

  if (info.criticalHigh !== undefined && value >= info.criticalHigh) return "CRITICAL_HIGH";
  if (info.criticalLow !== undefined && value <= info.criticalLow) return "CRITICAL_LOW";
  if (info.urgentHigh !== undefined && value >= info.urgentHigh) return "URGENT_HIGH";
  if (info.urgentLow !== undefined && value <= info.urgentLow) return "URGENT_LOW";
  if (info.refHigh !== null && value > info.refHigh) return "HIGH";
  if (info.refLow !== null && value < info.refLow) return "LOW";
  return "NORMAL";
}

export type TestResultView = {
  test: LabTest;
  label: string;
  category: LabCategory;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  current: number;
  first: number;
  min: number;
  max: number;
  count: number;
  flag: ValueFlag; // of the CURRENT value
  lastEnteredAt: Date;
  lastEnteredBy: StaffName;
  readings: { id: string; value: number; enteredAt: Date; enteredBy: StaffName }[];
};

// One entry per test that has readings, in the catalog's display order.
export function buildResultViews(readings: ReadingRow[]): TestResultView[] {
  const byTest = new Map<LabTest, ReadingRow[]>();
  for (const reading of readings) {
    const list = byTest.get(reading.test);

    if (list) list.push(reading);
    else byTest.set(reading.test, [reading]);
  }

  const views: TestResultView[] = [];
  for (const test of LAB_TEST_ORDER) {
    const rows = byTest.get(test);
    if (!rows || rows.length === 0) continue;

    const ordered = [...rows].sort((a, b) => a.enteredAt.getTime() - b.enteredAt.getTime());
    const values = ordered.map((row) => row.value);
    const first = ordered[0]!;
    const last = ordered[ordered.length - 1]!;
    const info = LAB_CATALOG[test];

    views.push({
      test,
      label: info.label,
      category: info.category,
      unit: info.unit,
      refLow: info.refLow,
      refHigh: info.refHigh,
      current: last.value,
      first: first.value,
      min: Math.min(...values),
      max: Math.max(...values),
      count: ordered.length,
      flag: flagFor(info, last.value),
      lastEnteredAt: last.enteredAt,
      lastEnteredBy: last.enteredBy,
      readings: ordered.map((row) => ({
        id: row.id,

        value: row.value,
        enteredAt: row.enteredAt,
        enteredBy: row.enteredBy,
      })),
    });
  }
  return views;
}