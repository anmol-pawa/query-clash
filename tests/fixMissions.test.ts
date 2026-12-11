import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { FIX_MISSIONS } from "@/content/chapters/fix";
import { CODEX } from "@/content/codex";
import { compareResults, evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";
import { lintOracle } from "@/lib/dialect/lint";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const mission = (id: string) => FIX_MISSIONS.find((m) => m.id === id)!;
const rows = async (id: string) => (await expectedFor(db, mission(id), "postgres"))!.rows.map((r) => r.map(String).join(":"));

describe("fix-the-query missions", () => {
  it("has unique ids, a buggy starter, hints and valid codex references", () => {
    expect(FIX_MISSIONS.length).toBe(5);
    expect(new Set(FIX_MISSIONS.map((m) => m.id)).size).toBe(FIX_MISSIONS.length);
    for (const m of FIX_MISSIONS) {
      expect(m.starter?.postgres, m.id).toBeTruthy();
      expect(m.starter?.oracle, m.id).toBeTruthy();
      expect(m.starter!.postgres).not.toBe(m.solution.postgres);
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
      expect(m.hidden, m.id).toBeTruthy();
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
    }
  });

  for (const m of FIX_MISSIONS) {
    it(`${m.id}: the fix passes in both dialects and the buggy starter fails`, async () => {
      expect(() => lintOracle(m.solution.oracle)).not.toThrow();
      expect((await evaluate(db, m, m.solution.postgres, "postgres")).correct, "postgres fix").toBe(true);
      expect((await evaluate(db, m, m.solution.oracle, "oracle")).correct, "oracle fix").toBe(true);
      const bug = await evaluate(db, m, m.starter!.postgres!, "postgres");
      expect(bug.run.ok, "the buggy query must run, not error").toBe(true);
      expect(bug.correct, "buggy starter must fail").toBe(false);
    });
    it(`${m.id}: the bug is visible on the hidden data too, and dialects agree`, async () => {
      const h = { ...m, id: `${m.id}#h`, setup: `${m.setup}\n${m.hidden}` };
      expect(compareResults(await expectedFor(db, h, "postgres"), await expectedFor(db, h, "oracle"), true)).toEqual({ ok: true });
      const buggy = await evaluate(db, h, m.starter!.postgres!, "postgres");
      expect(buggy.correct).toBe(false);
    });
  }

  it("left join: Cy and Di show 0 orders", async () => {
    expect(await rows("fix-left-join")).toEqual(["Ana:2", "Bo:3", "Cy:0", "Di:0"]);
  });
  it("fan-out: revenue counts each order once (Ana 150, Bo 100, units 4 and 5)", async () => {
    expect(await rows("fix-fanout")).toEqual(["Ana:150:4", "Bo:100:5"]);
  });
  it("where vs having: only eng (3) and hr (2) have 2+ active staff", async () => {
    expect(await rows("fix-where-having")).toEqual(["eng:3", "hr:2"]);
  });
  it("null compare: users 1, 3, 4, 6 are not banned", async () => {
    expect(await rows("fix-null-compare")).toEqual(["1", "3", "4", "6"]);
  });
  it("date range: orders 2 to 5 are in March", async () => {
    expect(await rows("fix-date-range")).toEqual(["2", "3", "4", "5"]);
  });
  it("hard-coding the visible answer fails on hidden data", async () => {
    const hard = "SELECT id FROM shop_orders WHERE id IN (2,3,4,5) ORDER BY id";
    expect((await evaluate(db, mission("fix-date-range"), hard, "postgres")).correct).toBe(false);
  });
  it("fixing the date range with an inclusive 23:59:59 bound is wrong on hidden data", async () => {
    const m = mission("fix-date-range");
    const near = "SELECT id FROM shop_orders WHERE placed_at BETWEEN TIMESTAMP '2026-03-01 00:00:00' AND TIMESTAMP '2026-03-31 23:59:58' ORDER BY id";
    expect((await evaluate(db, m, near, "postgres")).correct).toBe(false);
  });
});

import { createTables, firstUnfixed } from "@/lib/fix";
describe("fix mode helpers", () => {
  it("lists the CREATE TABLE statements of a setup", () => {
    const t = createTables(mission("fix-fanout").setup);
    expect(t.map((x) => x.split(" ")[0])).toEqual(["fx_customers", "fx_orders", "fx_items"]);
    expect(t[1]).toContain("total INTEGER NOT NULL");
    expect(createTables(undefined)).toEqual([]);
  });
  it("opens on the first unfixed mission", () => {
    expect(firstUnfixed(["a", "b", "c"], [])).toBe(0);
    expect(firstUnfixed(["a", "b", "c"], ["a", "b"])).toBe(2);
    expect(firstUnfixed(["a", "b"], ["a", "b"])).toBe(1);
  });
});
