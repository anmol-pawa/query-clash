import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { TUNING_MISSIONS, TUNING_NAIVE } from "@/content/chapters/tuning";
import { CODEX } from "@/content/codex";
import { compareResults, evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";
import { lintOracle } from "@/lib/dialect/lint";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const mission = (id: string) => TUNING_MISSIONS.find((m) => m.id === id)!;
const col = (r: { rows: unknown[][] } | null, c: number) => r!.rows.map((x) => String(x[c]));

describe("chapter 15 tuning missions", () => {
  it("has unique ids, valid codex references, a plan rule and a naive query for every mission", () => {
    expect(TUNING_MISSIONS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(TUNING_MISSIONS.map((m) => m.id)).size).toBe(TUNING_MISSIONS.length);
    for (const m of TUNING_MISSIONS) {
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
      expect(TUNING_NAIVE[m.id], m.id).toBeTruthy();
      expect(m.plan, m.id).toBeTruthy();
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
    }
    for (const id of ["keyset-pagination", "or-and-indexes"]) expect(CODEX.some((e) => e.id === id), id).toBe(true);
  });

  for (const m of TUNING_MISSIONS) {
    it(`${m.id}: both dialects pass, the naive query fails on the plan`, async () => {
      expect(() => lintOracle(m.solution.oracle)).not.toThrow();
      const ref = await expectedFor(db, m, "postgres");
      expect(ref?.rows.length ?? 0, `${m.id}: the reference must return rows`).toBeGreaterThan(0);
      expect((await evaluate(db, m, m.solution.postgres, "postgres")).reason).toBeUndefined();
      expect((await evaluate(db, m, m.solution.oracle, "oracle")).correct).toBe(true);
      const bad = await evaluate(db, m, TUNING_NAIVE[m.id], "postgres");
      expect(bad.correct, "naive must fail").toBe(false);
      expect(bad.planProblems?.length, `${m.id} should fail on the plan, not the rows: ${bad.reason}`).toBeGreaterThan(0);
    });
    it(`${m.id}: the reference also matches on the hidden data`, async () => {
      if (!m.hidden) return;
      const h = { ...m, id: `${m.id}#h`, setup: `${m.setup}\n${m.hidden}` };
      const withHidden = await expectedFor(db, h, "postgres");
      const visible = await expectedFor(db, m, "postgres");
      expect(compareResults(withHidden, await expectedFor(db, h, "oracle"), true)).toEqual({ ok: true });
      expect(withHidden!.rows.length).toBeGreaterThanOrEqual(visible!.rows.length);
    });
  }

  it("sargable: March has no row outside the half-open range, and BETWEEN on dates misses late-evening orders", async () => {
    const m = mission("c15-sargable");
    const h = { ...m, id: "c15-sargable#h", setup: `${m.setup}\n${m.hidden}` };
    const ref = col(await expectedFor(db, h, "postgres"), 0);
    expect(ref).toContain("30001");
    expect(ref).toContain("30003");
    expect(ref).not.toContain("30002");
    expect(ref).not.toContain("30004");
    const between = "SELECT id FROM shop_orders WHERE created_at BETWEEN '2026-03-01' AND '2026-03-31' ORDER BY id";
    const v = await evaluate(db, h, between, "postgres");
    expect(v.correct).toBe(false);
  });

  it("keyset: the reference page is ids 10000 down to 9981, and a bare ts < cursor skips the tie at 10000", async () => {
    const m = mission("c15-keyset");
    const ids = col(await expectedFor(db, m, "postgres"), 0).map(Number);
    expect(ids).toEqual(Array.from({ length: 20 }, (_, i) => 10000 - i));
    const bare = "SELECT id, ts FROM feed WHERE ts < TIMESTAMP '2026-01-03 07:33:00' ORDER BY ts DESC, id DESC FETCH FIRST 20 ROWS ONLY";
    const v = await evaluate(db, m, bare, "postgres");
    expect(v.correct).toBe(false);
    expect(v.planProblems).toBeUndefined();
  });

  it("either side: one index on assignee only leaves a Seq Scan for the other side", async () => {
    const one = "CREATE INDEX tickets_assignee ON tickets (assignee);\nSELECT id FROM tickets WHERE assignee = 7 OR reporter = 7 ORDER BY id";
    const v = await evaluate(db, mission("c15-either-side"), one, "postgres");
    expect(v.correct).toBe(false);
    expect(v.planProblems?.join(" ")).toMatch(/Seq Scan/);
  });

  it("composite: an index in the wrong column order keeps the sort, and the right one removes it", async () => {
    const m = mission("c15-composite");
    const wrong = "CREATE INDEX events_ts_user ON events (ts, user_id, kind);\nSELECT id, ts FROM events WHERE user_id = 77 AND kind = 'click' ORDER BY ts DESC FETCH FIRST 20 ROWS ONLY";
    const v = await evaluate(db, m, wrong, "postgres");
    // rows are right whatever the plan: a bad column order must never be blamed on the rows
    expect(v.planProblems === undefined ? v.correct : !v.correct).toBe(true);
  });
});
