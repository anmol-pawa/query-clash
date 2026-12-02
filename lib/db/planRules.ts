/**
 * Plan-based grading: pure helpers that check an `EXPLAIN (FORMAT JSON)` tree against a mission's `PlanRule`.
 * The tuning chapter grades what the planner does, not just which rows come back.
 */

/** One node of a PostgreSQL JSON plan (only the fields we read). */
export interface PlanNode {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Total Cost"?: number;
  "Plan Rows"?: number;
  Plans?: PlanNode[];
}

/** Which plan nodes a rule talks about. Every given field must match; omitted fields match anything. */
export interface PlanPattern {
  /** Exact node types, e.g. `["Seq Scan"]`. */
  node: string[];
  /** Restrict to scans of this table (compared case-insensitively). */
  relation?: string;
  /** Restrict to a node that uses this index name. */
  index?: string;
}

export interface PlanRule {
  /** Raw PostgreSQL to EXPLAIN after the player's script ran. Default: the player's final statement. */
  query?: string;
  /** Nodes that must not appear anywhere in the plan. */
  forbid?: PlanPattern[];
  /** Nodes that must appear at least once. */
  require?: PlanPattern[];
  /** The plan's total cost must stay at or below this. */
  maxCost?: number;
  /** Shown to the player when the rows are right but the plan is not. */
  why: string;
}

/** Scan nodes that walk an index (heap fetch or index-only). */
export const INDEX_SCANS = ["Index Scan", "Index Only Scan", "Bitmap Index Scan", "Bitmap Heap Scan"];
/** The full-table read. */
export const SEQ_SCAN = ["Seq Scan"];

export function flattenPlan(root: PlanNode): PlanNode[] {
  const out: PlanNode[] = [];
  const walk = (n: PlanNode) => {
    out.push(n);
    n.Plans?.forEach(walk);
  };
  walk(root);
  return out;
}

export function matches(n: PlanNode, p: PlanPattern): boolean {
  if (!p.node.includes(n["Node Type"])) return false;
  if (p.relation && n["Relation Name"]?.toLowerCase() !== p.relation.toLowerCase()) return false;
  if (p.index && n["Index Name"]?.toLowerCase() !== p.index.toLowerCase()) return false;
  return true;
}

const label = (p: PlanPattern) => `${p.node.join(" / ")}${p.relation ? ` on ${p.relation}` : ""}${p.index ? ` using ${p.index}` : ""}`;

export interface PlanVerdict {
  ok: boolean;
  /** Problems found, one line each. Empty when ok. */
  problems: string[];
}

/** Check a plan tree against a rule. */
export function checkPlan(root: PlanNode, rule: PlanRule): PlanVerdict {
  const nodes = flattenPlan(root);
  const problems: string[] = [];
  for (const p of rule.forbid ?? []) {
    if (nodes.some((n) => matches(n, p))) problems.push(`The plan still contains ${label(p)}.`);
  }
  for (const p of rule.require ?? []) {
    if (!nodes.some((n) => matches(n, p))) problems.push(`The plan has no ${label(p)}.`);
  }
  const cost = root["Total Cost"];
  if (rule.maxCost !== undefined && cost !== undefined && cost > rule.maxCost) {
    problems.push(`Plan cost ${Math.round(cost)} is above the limit of ${rule.maxCost}.`);
  }
  return { ok: problems.length === 0, problems };
}
