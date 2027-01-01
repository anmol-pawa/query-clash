import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import type { Mission } from "@/content/types";
import { evaluate, resetDatabase } from "@/lib/db/engine";
import { buffersTouched, checkPlan, rowsExamined, type PlanNode } from "@/lib/db/planRules";

describe("rowsExamined / buffersTouched", () => {
  const plan: PlanNode = {
    "Node Type": "Nested Loop",
    "Actual Rows": 6,
    "Actual Loops": 1,
    "Shared Hit Blocks": 10,
    "Shared Read Blocks": 2,
    Plans: [
      { "Node Type": "Seq Scan", "Relation Name": "a", "Actual Rows": 3, "Rows Removed by Filter": 97, "Actual Loops": 1 },
      {
        "Node Type": "Bitmap Heap Scan",
        "Relation Name": "b",
        "Actual Rows": 2,
        "Rows Removed by Index Recheck": 1,
        "Actual Loops": 3,
        Plans: [{ "Node Type": "Bitmap Index Scan", "Actual Rows": 2, "Actual Loops": 3 }],
      },
    ],
  };

  it("counts kept and discarded rows of table scans, times loops, and nothing else", () => {
    expect(rowsExamined(plan)).toBe(100 + 9);
    expect(buffersTouched(plan)).toBe(12);
  });

  it("checks the limits and refuses a plan that was never run", () => {
    const why = "too slow";
    expect(checkPlan(plan, { why, maxExamined: 109, maxBuffers: 12 }).ok).toBe(true);
    const over = checkPlan(plan, { why, maxExamined: 108, maxBuffers: 11 });
    expect(over.problems).toHaveLength(2);
    expect(checkPlan({ "Node Type": "Seq Scan" }, { why, maxExamined: 5 }).ok).toBe(false);
  });
});

describe("work-based grading on PGlite", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await PGlite.create();
    await resetDatabase(db);
  });

  const sql = "SELECT id FROM work WHERE grp = 7 ORDER BY id";
  const mission = (id: string, extra: Partial<Mission["plan"]> = {}): Mission => ({
    id,
    title: id,
    taunt: "",
    task: "",
    setup: "CREATE TABLE work AS SELECT g AS id, g % 500 AS grp FROM generate_series(1, 20000) g;",
    solution: { postgres: `CREATE INDEX work_grp ON work (grp);\n${sql}`, oracle: `CREATE INDEX work_grp ON work (grp);\n${sql}` },
    ordered: true,
    plan: { why: "Read only what you need.", maxExamined: 40, maxBuffers: 60, ...extra },
    hints: [],
    codex: [],
    tables: ["work"],
  });

  it("passes the indexed query and reports what it read", async () => {
    const m = mission("w-good");
    const v = await evaluate(db, m, m.solution.postgres, "postgres");
    expect(v.reason).toBeUndefined();
    expect(v.work?.examined).toBe(40);
    expect(v.work!.buffers).toBeLessThanOrEqual(60);
  });

  it("fails a full scan that returns the same rows", async () => {
    const v = await evaluate(db, mission("w-bad"), sql, "postgres");
    expect(v.correct).toBe(false);
    expect(v.work?.examined).toBe(20000);
    expect(v.reason).toMatch(/examined 20000 table rows/);
  });

  it("never executes a data-changing final statement to measure it", async () => {
    const m = mission("w-dml");
    const v = await evaluate(db, { ...m, check: "SELECT count(*) FROM work", plan: { ...m.plan!, query: undefined } }, "UPDATE work SET grp = grp WHERE id = 1", "postgres");
    expect(v.work).toBeUndefined();
    expect(v.correct).toBe(false);
  });
});
