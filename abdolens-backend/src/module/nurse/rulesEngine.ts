// Deterministic "RULES" triage source. No AI, no judgment call — just fixed
// thresholds on vitals and red flags. This is the one source that must
// ALWAYS work even if the AI service is down or slow.
//
// These exact numbers are a starting point, not a clinical standard — tune
// them freely. They live in this one function on purpose, so changing a
// threshold never touches the save logic around it.
import { UrgencyLevel } from "../../../generated/prisma/enums.js";
import type { SavePhysicalInput } from "./nurse.schemas.js";

export type RuleReason = { code: string; title: string; detail: string };

export function runRules(input: SavePhysicalInput): { level: UrgencyLevel; reasons: RuleReason[] } {
  const reasons: RuleReason[] = [];
  let level: UrgencyLevel = "STANDARD";

  const raise = (next: UrgencyLevel, reason: RuleReason) => {
    reasons.push(reason);
    if (rank(next) > rank(level)) level = next;
  };

  if (input.redFlags.length > 0) {
    raise("CRITICAL", {
      code: "RED_FLAG",
      title: "Red flag present",
      detail: `Marked: ${input.redFlags.join(", ")}`,
    });
  }

  if (input.systolic !== undefined && input.systolic < 90) {
    raise("CRITICAL", {
      code: "LOW_SYSTOLIC",
      title: "Low blood pressure",
      detail: `Systolic ${input.systolic} mmHg (< 90)`,
    });
  }

  if (input.spo2 !== undefined && input.spo2 < 90) {
    raise("CRITICAL", {
      code: "LOW_SPO2",
      title: "Low oxygen saturation",
      detail: `SpO2 ${input.spo2}% (< 90%)`,
    });
  }

  if (input.heartRate !== undefined && input.heartRate > 130) {
    raise("URGENT", {
      code: "HIGH_HEART_RATE",
      title: "High heart rate",
      detail: `${input.heartRate} bpm (> 130)`,
    });
  }

  if (input.painScore !== undefined && input.painScore >= 8) {
    raise("URGENT", {
      code: "SEVERE_PAIN",
      title: "Severe pain reported",
      detail: `Pain score ${input.painScore}/10`,
    });
  }

  if (input.temperatureC !== undefined && input.temperatureC >= 39) {
    raise("URGENT", {
      code: "HIGH_FEVER",
      title: "High fever",
      detail: `${input.temperatureC}°C (>= 39°C)`,
    });
  }

  if (reasons.length === 0) {
    reasons.push({
      code: "NO_TRIGGERS",
      title: "No rule triggered",
      detail: "Vitals and red flags are within the standard range.",
    });
  }

  return { level, reasons };
}

function rank(level: UrgencyLevel): number {
  return { STANDARD: 0, URGENT: 1, CRITICAL: 2 }[level];
}
