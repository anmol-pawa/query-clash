import type { CaseStudy } from "@/content/cases/caseStudies";
import { closeTo } from "@/lib/dbms/capacity";

export interface CaseAnswers {
  /** Decision id -> index of the chosen option. */
  picks: Record<string, number>;
  /** Estimate id -> what the player typed. */
  numbers: Record<string, string>;
}

/** Read a typed number: commas and spaces are allowed; anything else is not a number. */
export function parseEstimate(text: string | undefined): number {
  const clean = (text ?? "").replace(/[,\s_]/g, "");
  return /^\d+(\.\d+)?$|^\.\d+$/.test(clean) ? Number(clean) : NaN;
}

/** Ids of the cases solved so far, adding `id` when the grade is full marks. */
export function rememberSolved(solved: readonly string[], id: string, grade: { score: number; total: number }): string[] {
  return grade.score === grade.total && !solved.includes(id) ? [...solved, id] : [...solved];
}

export function gradeCase(study: CaseStudy, answers: CaseAnswers) {
  const decisions = Object.fromEntries(study.decisions.map((d) => [d.id, !!d.choices[answers.picks[d.id]]?.correct]));
  const estimates = Object.fromEntries(study.estimates.map((e) => [e.id, closeTo(parseEstimate(answers.numbers[e.id]), e.expected)]));
  const marks = [...Object.values(decisions), ...Object.values(estimates)];
  return { decisions, estimates, score: marks.filter(Boolean).length, total: marks.length };
}
