import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import type { Mission } from "@/content/types";
import { evaluate, resetDatabase } from "@/lib/db/engine";
import { INDEX_SCANS, SEQ_SCAN, checkPlan, flattenPlan, type PlanNode } from "@/lib/db/planRules";

const node = (t: string, extra: Partial<PlanNode> = {}, plans?: PlanNode[]): PlanNode => ({ "Node Type": t, ...extra, Plans: plans });

describe("checkPlan (pure)", () => {
  const tree = node("Sort", { "Total Cost": 500 }, [node("Seq Scan", { "Relation Name": "Big" })]);
  it("flattens nested plans", () => {
    expect(flattenPlan(tree).map((n) => n["Node Type"])).toEqual(["Sort", "Seq Scan"]);
  });
  it("forbid and require patterns, relation names are case-insensitive", () => {
    const rule = { why: "x", forbid: [{ node: SEQ_SCAN, relation: "big" }, { node: ["Sort"] }], require: [{ node: INDEX_SCANS }] };
    const v = checkPlan(tree, rule);
    expect(v.ok).toBe(false);
    expect(v.problems).toHaveLength(3);
    expect(checkPlan(tree, { why: "x", forbid: [{ node: SEQ_SCAN, relation: "other" }] }).ok).toBe(true);
  });
  it("matches an index by name and enforces maxCost", () => {
    const t = node("Index Scan", { "Index Name": "idx_a", "Total Cost": 20 });
    expect(checkPlan(t, { why: "x", require: [{ node: INDEX_SCANS, index: "IDX_A" }], maxCost: 30 }).ok).toBe(true);
    expect(checkPlan(t, { why: "x", require: [{ node: INDEX_SCANS, index: "idx_b" }] }).ok).toBe(false);
    expect(checkPlan(t, { why: "x", maxCost: 10 }).problems[0]).toMatch(/above the limit/);
  });
});

/** A seeded 20 000-row table, deterministic (no random()). */
const SETUP = `
CREATE TABLE plan_events AS
SELECT g AS id, (g * 7919) % 2000 AS user_id, DATE '2026-01-01' + (g % 365) AS day, (g * 31) % 100 AS score
FROM generate_series(1, 20000) g;
ALTER TABLE plan_events ADD PRIMARY KEY (id);`;

const mission: Mission = {
  id: "plan-test",
  title: "t",
  taunt: "t",
  task: "t",
  setup: SETUP,
  solution: {
    postgres: "CREATE INDEX plan_events_user ON plan_events (user_id);\nSELECT id FROM plan_events WHERE user_id = 42 ORDER BY id;",
    oracle: "CREATE INDEX plan_events_user ON plan_events (user_id);\nSELECT id FROM plan_events WHERE user_id = 42 ORDER BY id;",
  },
  ordered: true,
  hints: [],
  codex: [],
  tables: [],
  plan: { why: "Reading 20 000 rows to find 10 is wasteful.", forbid: [{ node: SEQ_SCAN, relation: "plan_events" }], require: [{ node: INDEX_SCANS, relation: "plan_events" }] },
};

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

describe("plan-graded missions on PGlite", () => {
  it("the reference (index then select) passes", async () => {
    const v = await evaluate(db, mission, mission.solution.postgres, "postgres");
    expect(v.reason).toBeUndefined();
    expect(v.correct).toBe(true);
  });
  it("same rows without the index fail on the plan, with a reason and the plan text", async () => {
    const v = await evaluate(db, mission, "SELECT id FROM plan_events WHERE user_id = 42 ORDER BY id;", "postgres");
    expect(v.correct).toBe(false);
    expect(v.reason).toMatch(/Right rows, wrong plan/);
    expect(v.planProblems?.join(" ")).toMatch(/Seq Scan/);
    expect(v.plan).toMatch(/Seq Scan/);
  });
  it("wrong rows are reported as wrong rows, not as a plan problem", async () => {
    const v = await evaluate(db, mission, "CREATE INDEX plan_events_user ON plan_events (user_id);\nSELECT id FROM plan_events WHERE user_id = 43 ORDER BY id;", "postgres");
    expect(v.correct).toBe(false);
    expect(v.planProblems).toBeUndefined();
  });
  it("ending on DDL leaves nothing to inspect and fails the plan", async () => {
    const v = await evaluate(db, mission, "CREATE INDEX plan_events_user ON plan_events (user_id);", "postgres");
    expect(v.correct).toBe(false);
  });
  it("a plan.query is explained instead of the final statement", async () => {
    const m: Mission = { ...mission, id: "plan-test-q", plan: { ...mission.plan!, query: "SELECT id FROM plan_events WHERE user_id = 42 ORDER BY id" } };
    const v = await evaluate(db, m, "CREATE INDEX plan_events_user ON plan_events (user_id);\nSELECT id FROM plan_events WHERE user_id = 42 ORDER BY id;", "postgres");
    expect(v.correct).toBe(true);
  });
  it("the state resets: the index from one attempt does not leak into the next", async () => {
    await evaluate(db, mission, mission.solution.postgres, "postgres");
    const v = await evaluate(db, mission, "SELECT id FROM plan_events WHERE user_id = 42 ORDER BY id;", "postgres");
    expect(v.correct).toBe(false);
  });
});
