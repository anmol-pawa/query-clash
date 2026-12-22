import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { PRACTICE_MISSIONS, PRACTICE_NAIVE } from "@/content/chapters/practice";
import { CODEX } from "@/content/codex";
import { compareResults, evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";
import { lintOracle } from "@/lib/dialect/lint";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const mission = (id: string) => PRACTICE_MISSIONS.find((m) => m.id === id)!;
const rows = async (id: string) => (await expectedFor(db, mission(id), "postgres"))!.rows.map((r) => r.map(String).join(":"));

describe("K2 practice missions", () => {
  it("has unique ids, valid codex references, hints and a naive query for each", () => {
    expect(PRACTICE_MISSIONS.length).toBe(24);
    expect(new Set(PRACTICE_MISSIONS.map((m) => m.id)).size).toBe(24);
    for (const m of PRACTICE_MISSIONS) {
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
      expect(PRACTICE_NAIVE[m.id], m.id).toBeTruthy();
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
      expect(m.hidden, m.id).toBeTruthy();
    }
  });

  for (const m of PRACTICE_MISSIONS) {
    it(`${m.id}: both dialects pass, the naive attempt fails on visible and hidden data`, async () => {
      expect(() => lintOracle(m.solution.oracle)).not.toThrow();
      expect((await evaluate(db, m, m.solution.postgres, "postgres")).correct, "postgres reference").toBe(true);
      expect((await evaluate(db, m, m.solution.oracle, "oracle")).correct, "oracle reference").toBe(true);
      const naive = await evaluate(db, m, PRACTICE_NAIVE[m.id], "postgres");
      expect(naive.run.ok, "naive must run").toBe(true);
      expect(naive.correct, "naive must fail").toBe(false);
      const h = { ...m, id: `${m.id}#h`, setup: `${m.setup}\n${m.hidden}` };
      expect(compareResults(await expectedFor(db, h, "postgres"), await expectedFor(db, h, "oracle"), !!m.ordered)).toEqual({ ok: true });
      const hn = await evaluate(db, h, PRACTICE_NAIVE[m.id], "postgres");
      expect(hn.correct, "naive must also fail on hidden data").toBe(false);
    });
  }

  it("dedupe keeps ids 2, 3, 5", async () => expect(await rows("pr-dedupe")).toEqual(["2:ann@x.io", "3:bob@x.io", "5:cy@x.io"]));
  it("running balance restarts per account", async () =>
    expect(await rows("pr-running-balance")).toEqual(["1:A:100", "2:B:50", "3:A:70", "4:B:70", "5:A:20", "6:B:0"]));
  it("top 2 per dept", async () =>
    expect(await rows("pr-top2-dept")).toEqual(["eng:Ann:140", "eng:Cy:130", "hr:Flo:70", "ops:Ed:95", "ops:Di:90"]));
  it("funnel counts only users with all earlier steps (3, 2, 1)", async () => expect(await rows("pr-funnel")).toEqual(["3:2:1"]));
  it("lapsed clients are Bo and Di", async () => expect(await rows("pr-lapsed")).toEqual(["Bo", "Di"]));
  it("rolling window shortens across gaps (10, 30, 25, 12, 3)", async () =>
    expect(await rows("pr-rolling3")).toEqual(["1:10", "2:30", "4:25", "5:12", "8:3"]));
  it("retention cohorts: day 1 has 3 users, 2 back; day 2 has 2, 1 back", async () =>
    expect(await rows("pr-retention")).toEqual(["1:3:2", "2:2:1"]));
  it("sessions: a gap of exactly 30 minutes stays in the session", async () =>
    expect(await rows("pr-sessions")).toEqual(["1:3", "2:1", "3:1"]));
  it("overlap: back-to-back bookings are not a pair", async () => expect(await rows("pr-overlap")).toEqual(["1:2", "4:5"]));
  it("pivot fills empty quarters with 0", async () =>
    expect(await rows("pr-pivot")).toEqual(["E:0:0:5:0", "N:150:70:0:0", "S:0:30:0:10"]));
  it("median interpolates for even counts", async () => expect(await rows("pr-median")).toEqual(["A:25", "B:7", "C:4"]));
  it("islands: three streaks for user 1, one for user 2", async () =>
    expect(await rows("pr-islands")).toEqual(["1:1:3:3", "1:5:6:2", "1:9:9:1", "2:4:5:2"]));
  it("second pay ignores ties on the top value", async () => expect(await rows("pr-second-pay")).toEqual(["150"]));
  it("second pay is NULL with one distinct salary", async () => {
    const one = { ...mission("pr-second-pay"), id: "pr-second-pay#one", setup: "CREATE TABLE pr_pay (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL, salary INTEGER NOT NULL);\nINSERT INTO pr_pay VALUES (1,'A',5),(2,'B',5);", hidden: "" };
    expect((await expectedFor(db, one, "postgres"))!.rows).toEqual([[null]]);
  });
  it("shelf warmers are Cap and Ink even with a NULL line", async () => expect(await rows("pr-never-ordered")).toEqual(["Cap", "Ink"]));
  it("paid more than the boss: Ann and Di", async () => expect(await rows("pr-paid-more")).toEqual(["Ann", "Di"]));
  it("latest status per order", async () => expect(await rows("pr-latest-status")).toEqual(["10:shipped", "11:cancelled", "12:new"]));
  it("month over month has NULL first", async () =>
    expect(await rows("pr-mom")).toEqual(["1:100:null", "2:130:30", "3:90:-40", "4:90:0"]));
  it("shares are fractional percentages", async () => expect(await rows("pr-share")).toEqual(["eng:62.5", "ops:27.1", "hr:10.4"]));
  it("mutual pairs appear once", async () => expect(await rows("pr-mutual")).toEqual(["1:2", "3:4"]));
  it("low or missing bonus: Bo and Cy", async () => expect(await rows("pr-low-bonus")).toEqual(["Bo:500", "Cy:null"]));
  it("only Ann bought the whole catalogue", async () => expect(await rows("pr-bought-all")).toEqual(["Ann"]));
  it("sales use the price in effect on the day", async () =>
    expect(await rows("pr-asof")).toEqual(["1:10", "2:24", "3:33", "4:30", "5:70"]));
  it("nested and touching meetings merge", async () => expect(await rows("pr-merge")).toEqual(["0:75", "90:100"]));
  it("peak is 2: a call ending at 20 does not meet one starting at 20", async () => expect(await rows("pr-peak")).toEqual(["2"]));
});
