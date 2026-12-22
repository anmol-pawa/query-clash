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
    expect(new Set(ids).size).toBe(5);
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
      expect(compareResults(await expectedFor(db, h, "postgres"), await expectedFor(db, h, "oracle"), true)).toEqual({ ok: true });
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
  });
});
