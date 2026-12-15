// The lab "alarm". Looks at the results saved so far and says whether they are
// URGENT or CRITICAL. Pure functions: no database, no Express.
//
// Rule of thumb: for each test the WORST value ever saved counts (the highest
// value is checked against the high limits, the lowest against the low limits).
// A scary value that was real stays scary even if a repeat looks better; a typo
// is fixed by VOIDING it, not by typing a better number on top.
// The limits themselves live in lab.catalog.ts.
//
// The alarm is computed every time it is needed (never stored). When it
// matters (urgency raised, forwarded, downgraded, done) a copy is saved in
// LabEvent.alertSnapshot so the doctor can see what the lab saw.
import type { LabTest, UrgencyLevel } from "../../../generated/prisma/enums.js";
import { URGENCY_RANK } from "../nurse/nurse.constants.js";
import { LAB_CATALOG, type LabTestInfo } from "./lab.catalog.js";
import type { TestResultView } from "./lab.results.js";

export type LabFinding = {
  code: string; // "LIPASE_HIGH", "INFLAMMATORY_RESPONSE" ...
  level: UrgencyLevel; // URGENT or CRITICAL
  title: string; // the bold part, e.g. "Lipase 420 U/L"
  detail: string; // the sentence after it
  tests: LabTest[];
};

export type LabEvaluation = { level: UrgencyLevel; findings: LabFinding[] };

export type LabAlert = {
  // CRITICAL_FINDINGS / URGENT_FINDINGS: the labs themselves are alarming.
  // NEEDS_DECISION: the patient arrived URGENT/CRITICAL from the physical exam but
  //   the labs entered so far are normal -> the lab decides: downgrade or forward.
  kind: "CRITICAL_FINDINGS" | "URGENT_FINDINGS" | "NEEDS_DECISION";

  level: UrgencyLevel; // what the LABS say (STANDARD when kind is NEEDS_DECISION)
  title: string;
  message: string;
  findings: LabFinding[];
};

// Combined patterns (working defaults, like the limits in lab.catalog.ts).
const INFLAMMATION = { crp: 50, wbc: 12 }; // CRP and WBC both at or above these
const BILE_BLOCK = { bilirubinTotal: 2 }; // total bilirubin at or above this AND ALP or GGT above range

type Hit = { direction: "HIGH" | "LOW"; level: "URGENT" | "CRITICAL"; limit: number; value: number };

function limitHit(info: LabTestInfo, direction: "HIGH" | "LOW", value: number): Hit | null {
  if (direction === "HIGH") {
    if (info.criticalHigh !== undefined && value >= info.criticalHigh) {
      return { direction, level: "CRITICAL", limit: info.criticalHigh, value };
    }
    if (info.urgentHigh !== undefined && value >= info.urgentHigh) {
      return { direction, level: "URGENT", limit: info.urgentHigh, value };
    }
    return null;
  }
  if (info.criticalLow !== undefined && value <= info.criticalLow) {
    return { direction, level: "CRITICAL", limit: info.criticalLow, value };
  }
  if (info.urgentLow !== undefined && value <= info.urgentLow) {
    return { direction, level: "URGENT", limit: info.urgentLow, value };
  }
  return null;
}

// 420 -> "420", 1.2345 -> "1.23"

const fmt = (n: number) => String(Number(n.toFixed(2)));

function evaluateTest(view: TestResultView): LabFinding | null {
  const info = LAB_CATALOG[view.test];
  const high = limitHit(info, "HIGH", view.max);
  const low = limitHit(info, "LOW", view.min);
  // Both sides out of range is very unlikely (one of them is probably a typo); report the worse one.
  const worst = high && low ? (URGENCY_RANK[low.level] > URGENCY_RANK[high.level] ? low : high) : (high ?? low);
  if (!worst) return null;

  const word = worst.direction === "HIGH" ? "high" : "low";
  const side = worst.direction === "HIGH" ? "above" : "below";
  const parts = [
    `${worst.level === "CRITICAL" ? "Critical" : "Urgent"} ${word} (alarm limit: at or ${side} ${fmt(worst.limit)} ${info.unit})`,
  ];
  if (worst.direction === "HIGH" && info.refHigh !== null && info.refHigh > 0) {
    parts.push(`${(worst.value / info.refHigh).toFixed(1)}x the upper limit`);
  }
  let detail = `${parts.join(", ")}.`;
  if (info.hint) detail += ` ${info.hint}`;

  return {
    code: `${view.test}_${worst.direction}`,
    level: worst.level,
    title: `${info.label} ${fmt(worst.value)} ${info.unit}`,
    detail,
    tests: [view.test],
  };
}

export function evaluateLabs(views: TestResultView[]): LabEvaluation {
  const findings: LabFinding[] = [];


  for (const view of views) {
    const finding = evaluateTest(view);
    if (finding) findings.push(finding);
  }

  const byTest = new Map(views.map((view) => [view.test, view]));

  // Pattern 1: strong inflammation (CRP + WBC together), even if each alone is below its own limit.
  const crp = byTest.get("CRP");
  const wbc = byTest.get("WBC");
  if (crp && wbc && crp.max >= INFLAMMATION.crp && wbc.max >= INFLAMMATION.wbc) {
    findings.push({
      code: "INFLAMMATORY_RESPONSE",
      level: "URGENT",
      title: `CRP ${fmt(crp.max)} ${crp.unit} + WBC ${fmt(wbc.max)} ${wbc.unit}`,
      detail: "Strong inflammation: may fit cholecystitis, appendicitis or diverticulitis. The doctor decides.",
      tests: ["CRP", "WBC"],
    });
  }

  // Pattern 2: bile not draining (bilirubin up AND ALP or GGT above their normal range).
  const bili = byTest.get("BILIRUBIN_TOTAL");
  const alp = byTest.get("ALP");
  const ggt = byTest.get("GGT");
  const alpUp = alp !== undefined && alp.refHigh !== null && alp.max > alp.refHigh;
  const ggtUp = ggt !== undefined && ggt.refHigh !== null && ggt.max > ggt.refHigh;
  if (bili && bili.max >= BILE_BLOCK.bilirubinTotal && (alpUp || ggtUp)) {
    findings.push({
      code: "BLOCKED_BILE_FLOW",
      level: "URGENT",
      title: `Bilirubin ${fmt(bili.max)} ${bili.unit} + raised ${alpUp ? "ALP" : "GGT"}`,

      detail: "Bile may not be draining: may fit a stone in the bile duct or cholangitis. The doctor decides.",
      tests: ["BILIRUBIN_TOTAL", alpUp ? "ALP" : "GGT"],
    });
  }

  // Most severe first (the sort is stable, so the catalog order is kept inside a level).
  findings.sort((a, b) => URGENCY_RANK[b.level] - URGENCY_RANK[a.level]);

  const level: UrgencyLevel = findings.length === 0 ? "STANDARD" : (findings[0]!.level);
  return { level, findings };
}

// The red/orange card on the lab screen. Returns null when there is nothing to say.
export function buildAlert(
  evaluation: LabEvaluation,
  admissionUrgency: UrgencyLevel,
  testsEntered: number,
): LabAlert | null {
  if (testsEntered === 0) return null; // nothing saved yet, nothing to judge

  if (evaluation.level === "CRITICAL") {
    return {
      kind: "CRITICAL_FINDINGS",
      level: "CRITICAL",
      title: "CRITICAL LAB VALUE ALERT",
      message: "A critical lab limit was reached. Check the findings, then forward to radiology if imaging is needed.",
      findings: evaluation.findings,
    };
  }

  if (evaluation.level === "URGENT") {
    return {

      kind: "URGENT_FINDINGS",
      level: "URGENT",
      title: "ABNORMAL LAB VALUES",
      message: "The labs need urgent attention. Check the findings, then forward to radiology if imaging is needed.",
      findings: evaluation.findings,
    };
  }

  // Labs look fine, but the physical exam said URGENT or CRITICAL: the lab has to decide.
  if (URGENCY_RANK[admissionUrgency] >= URGENCY_RANK.URGENT) {
    return {
      kind: "NEEDS_DECISION",
      level: "STANDARD",
      title: "LABS SHOW NOTHING URGENT SO FAR",
      message: `The patient arrived ${admissionUrgency} from the physical exam, but the labs entered so far are inside the alarm limits. Downgrade to Standard, or forward to radiology if imaging is still needed.`,
      findings: [],
    };
  }

  return null;
}