import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { WRITES_MISSIONS, WRITES_NAIVE } from "@/content/chapters/writes";
import { CODEX } from "@/content/codex";
import { compareResults, evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";
import { lintOracle } from "@/lib/dialect/lint";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const mission = (id: string) => WRITES_MISSIONS.find((m) => m.id === id)!;

describe("chapter 16 writes and integrity missions", () => {
  it("has unique ids, valid codex references and a naive query for every mission", () => {
    expect(WRITES_MISSIONS.length).toBe(6);
    expect(new Set(WRITES_MISSIONS.map((m) => m.id)).size).toBe(WRITES_MISSIONS.length);
    for (const m of WRITES_MISSIONS) {
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
      expect(WRITES_NAIVE[m.id], m.id).toBeTruthy();
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
    }
  });

  for (const m of WRITES_MISSIONS) {
    it(`${m.id}: both dialects pass and the naive attempt fails`, async () => {
      expect(() => lintOracle(m.solution.oracle)).not.toThrow();
      expect((await evaluate(db, m, m.solution.postgres, "postgres")).correct, "postgres reference").toBe(true);
      expect((await evaluate(db, m, m.solution.oracle, "oracle")).correct, "oracle reference").toBe(true);
      expect((await evaluate(db, m, WRITES_NAIVE[m.id], "postgres")).correct, "naive must fail").toBe(false);
    });
    it(`${m.id}: reference matches on hidden data`, async () => {
      if (!m.hidden) return;
      const h = { ...m, id: `${m.id}#h`, setup: `${m.setup}\n${m.hidden}` };
      expect(compareResults(await expectedFor(db, h, "postgres"), await expectedFor(db, h, "oracle"), true)).toEqual({ ok: true });
    });
  }

  it("upsert: the reference adds the batch (blog 2, docs 5, home 13)", async () => {
    const r = (await expectedFor(db, mission("c16-upsert"), "postgres"))!;
    expect(r.rows.map((x) => x.join("="))).toEqual(["blog=2", "docs=5", "home=13"]);
  });

  it("upsert: overwriting instead of adding is graded wrong", async () => {
    const over = "INSERT INTO page_views VALUES ('home', 3), ('docs', 1), ('blog', 2) ON CONFLICT (page) DO UPDATE SET views = EXCLUDED.views;\nSELECT page, views FROM page_views ORDER BY page";
    expect((await evaluate(db, mission("c16-upsert"), over, "postgres")).correct).toBe(false);
  });

  it("archive: the reference leaves 3 live and 3 archived tickets", async () => {
    const r = (await expectedFor(db, mission("c16-archive"), "postgres"))!;
    expect(r.rows.map((x) => x.join(":"))).toEqual(["archive:2", "archive:4", "archive:5", "live:1", "live:3", "live:6"]);
  });

  it("update-join: unmatched skus keep their price and Z9 is not invented", async () => {
    const r = (await expectedFor(db, mission("c16-update-join"), "postgres"))!;
    expect(r.rows.map((x) => `${x[0]}=${Number(x[1])}`)).toEqual(["A1=10", "B2=25", "C3=30", "D4=38"]);
  });

  it("skip-locked: the claim takes ids 2, 5 (priority 9) and 4 (priority 7), skipping the done job", async () => {
    const r = (await expectedFor(db, mission("c16-skip-locked"), "postgres"))!;
    const claimed = r.rows.filter((x) => x[1] === "running").map((x) => Number(x[0]));
    expect(claimed).toEqual([2, 4, 5]);
  });

  it("partial unique: a second live Ann is still rejected, a deleted one is not", async () => {
    const dup = await db.exec(
      "BEGIN; CREATE TABLE members_t (id INT PRIMARY KEY, email TEXT, deleted_at TIMESTAMP); CREATE UNIQUE INDEX mt_live ON members_t (email) WHERE deleted_at IS NULL; INSERT INTO members_t VALUES (1,'a',NULL),(2,'a',now()); COMMIT;",
    );
    expect(dup).toBeTruthy();
    await expect(db.exec("INSERT INTO members_t VALUES (3,'a',NULL)")).rejects.toThrow(/duplicate key/);
    await db.exec("DROP TABLE members_t");
  });

  it("deferred swap: the plain UPDATE fails on PostgreSQL's immediate unique check", async () => {
    const v = await evaluate(db, mission("c16-deferred-swap"), WRITES_NAIVE["c16-deferred-swap"], "postgres");
    expect(v.run.ok).toBe(false);
  });
});
