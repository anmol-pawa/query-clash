import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ALL_MISSIONS } from "@/content/chapters";
import { DIALECT_MISSIONS, DIALECT_NAIVE } from "@/content/chapters/dialects";
import { FIX_MISSIONS } from "@/content/chapters/fix";
import { PRACTICE_MISSIONS } from "@/content/chapters/practice";
import { CODEX } from "@/content/codex";
import { compareResults, evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const DIALECTS = ["postgres", "oracle"] as const;
const rows = async (id: string) =>
  (await expectedFor(db, DIALECT_MISSIONS.find((m) => m.id === id)!, "postgres"))!.rows.map((r) =>
    r.map(String).join(":"),
  );

describe("K3 dialect pairs", () => {
  it("has unique ids, differing forms, hints and valid codex references", () => {
    const ids = DIALECT_MISSIONS.map((m) => m.id);
    const others = new Set([...ALL_MISSIONS, ...FIX_MISSIONS, ...PRACTICE_MISSIONS].map((m) => m.id));
    expect(new Set(ids).size).toBe(15);
    for (const m of DIALECT_MISSIONS) {
      expect(others.has(m.id)).toBe(false);
      expect(m.solution.oracle).not.toBe(m.solution.postgres);
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
    }
  });

  for (const m of DIALECT_MISSIONS) {
    it(`${m.id}: both forms agree and both naive attempts fail, on visible and hidden data`, async () => {
      const h = { ...m, id: `${m.id}#h`, setup: `${m.setup}\n${m.hidden}` };
      expect(compareResults(await expectedFor(db, h, "postgres"), await expectedFor(db, h, "oracle"), !!m.ordered)).toEqual({ ok: true });
      for (const d of DIALECTS) {
        const ok = await evaluate(db, m, m.solution[d], d);
        expect(ok.correct, `${d} reference: ${ok.reason}`).toBe(true);
        for (const x of [m, h]) {
          const naive = await evaluate(db, x, DIALECT_NAIVE[m.id][d], d);
          expect(naive.run.ok, `${d} naive runs`).toBe(true);
          expect(naive.correct, `${d} naive fails`).toBe(false);
        }
      }
    });
  }

  it("expected rows", async () => {
    expect(await rows("dx-decode-null")).toEqual(["1:North", "2:South", "3:Unknown", "4:Other"]);
    expect(await rows("dx-rownum")).toEqual(["4:90", "6:90", "5:50"]);
    expect(await rows("dx-add-months")).toEqual(["1:2026-07-15", "2:2026-09-10", "3:2027-02-28"]);
    expect(await rows("dx-connect-by")).toEqual(["Bea:1", "Dot:2", "Eli:2", "Fox:3"]);
    expect(await rows("dx-row-generator")).toEqual(["1:15", "2:0", "3:20", "4:8", "5:0", "6:12", "7:0"]);
    expect(await rows("dx-pivot")).toEqual(["Ana:25:20", "Ben:null:5"]);
    expect(await rows("dx-merge")).toEqual(["AXE:12", "BOW:2", "CAP:9", "DIM:6"]);
    expect(await rows("dx-nvl2")).toEqual(["1:110:bonus", "2:200:none", "3:150:bonus"]);
    expect((await rows("dx-with-ties")).sort()).toEqual(["Ivy:90", "Jon:80", "Kit:70", "Lou:70"]);
    expect(await rows("dx-date-math")).toEqual(["1:2026-01-01:15", "2:2026-01-01:6", "3:2026-03-01:null"]);
    expect(await rows("dx-latest-reading")).toEqual(["A:2026-05-03:40", "B:2026-05-02:55"]);
    expect(await rows("dx-listagg")).toEqual(["blue:Ben,Noa", "red:Amy,Zed"]);
    expect((await rows("dx-minus")).sort()).toEqual(["b@x.io", "c@x.io"]);
    expect((await rows("dx-path")).sort()).toEqual(["Camp:/Gear/Camp", "Food:/Food", "Gear:/Gear", "Tents:/Gear/Camp/Tents"]);
    expect(await rows("dx-plus-join")).toEqual(["Ants:2", "Bats:0", "Cats:0"]);
  });

  it("grades check-based missions on the hidden data too", async () => {
    const m = DIALECT_MISSIONS.find((x) => x.id === "dx-merge")!;
    // Right on the visible rows (only AXE and DIM arrive), wrong once BOW is delivered: it hard-codes AXE as the only match.
    const sql =
      "INSERT INTO dx_stock (sku, qty) SELECT sku, SUM(qty) FROM dx_delivery GROUP BY sku " +
      "ON CONFLICT (sku) DO UPDATE SET qty = CASE WHEN dx_stock.sku = 'AXE' THEN dx_stock.qty + EXCLUDED.qty ELSE EXCLUDED.qty END";
    const v = await evaluate(db, m, sql, "postgres");
    expect(v.correct).toBe(false);
    expect(v.reason).toContain("hidden test case");
  });

  it("accepts the other common forms", async () => {
    const run = async (id: string, sql: string, d: "postgres" | "oracle") => {
      const v = await evaluate(db, DIALECT_MISSIONS.find((x) => x.id === id)!, sql, d);
      expect(v.correct, `${id} ${d}: ${v.reason}`).toBe(true);
    };
    const dense = await evaluate(
      db,
      DIALECT_MISSIONS.find((x) => x.id === "dx-with-ties")!,
      "SELECT player, score FROM (SELECT player, score, DENSE_RANK() OVER (ORDER BY score DESC) AS p FROM dx_scores) s WHERE p <= 3",
      "postgres",
    );
    expect(dense.correct).toBe(false);
    expect(dense.reason).toContain("hidden test case");
    await run("dx-with-ties", "SELECT player, score FROM dx_scores ORDER BY score DESC FETCH FIRST 3 ROWS WITH TIES", "oracle");
    await run(
      "dx-merge",
      "MERGE INTO dx_stock s USING (SELECT sku, SUM(qty) AS qty FROM dx_delivery GROUP BY sku) d ON s.sku = d.sku WHEN MATCHED THEN UPDATE SET qty = s.qty + d.qty WHEN NOT MATCHED THEN INSERT (sku, qty) VALUES (d.sku, d.qty)",
      "postgres",
    );
  });
});
