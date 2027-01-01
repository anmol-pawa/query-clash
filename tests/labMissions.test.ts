import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ALL_MISSIONS } from "@/content/chapters";
import { DIALECT_MISSIONS } from "@/content/chapters/dialects";
import { FIX_MISSIONS } from "@/content/chapters/fix";
import { LAB_MISSIONS } from "@/content/chapters/lab";
import { PLPGSQL_MISSIONS } from "@/content/chapters/plpgsql";
import { PRACTICE_MISSIONS } from "@/content/chapters/practice";
import { CODEX } from "@/content/codex";
import { SQL_MISSIONS } from "@/content/interview/sql";
import { evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const mission = (id: string) => LAB_MISSIONS.find((m) => m.id === id)!;

/** Plausible half-fixes: right rows, still too much work (or the wrong shortcut). */
const HALF_FIX: Record<string, string> = {
  "lab-cast": "CREATE INDEX lab_accounts_owner ON lab_accounts (owner);\nSELECT id, owner FROM lab_accounts WHERE account_no::int = 4242",
  "lab-exists": "SELECT c.id, c.name FROM lab_clients c WHERE EXISTS (SELECT 1 FROM lab_sales s WHERE s.client_id = c.id AND s.amount > 990) ORDER BY c.id",
  "lab-latest":
    "CREATE INDEX lab_readings_latest ON lab_readings (sensor_id, ts DESC);\nSELECT DISTINCT ON (sensor_id) sensor_id, ts, value FROM lab_readings ORDER BY sensor_id, ts DESC",
  "lab-queue":
    "CREATE INDEX lab_jobs_created ON lab_jobs (created_at);\nSELECT id, created_at FROM lab_jobs WHERE status = 'pending' ORDER BY created_at FETCH FIRST 10 ROWS ONLY",
  "lab-page":
    "CREATE INDEX lab_orders_total ON lab_orders (total);\nSELECT b.id, b.name, (SELECT COUNT(*) FROM lab_orders o WHERE o.buyer_id = b.id) AS orders FROM lab_buyers b ORDER BY b.id FETCH FIRST 20 ROWS ONLY",
};

describe("Performance Lab missions", () => {
  it("has its own ids, real codex links, a work limit and hints", () => {
    expect(LAB_MISSIONS.length).toBeGreaterThanOrEqual(5);
    const others = new Set([...ALL_MISSIONS, ...FIX_MISSIONS, ...PRACTICE_MISSIONS, ...DIALECT_MISSIONS, ...PLPGSQL_MISSIONS, ...SQL_MISSIONS].map((m) => m.id));
    expect(new Set(LAB_MISSIONS.map((m) => m.id)).size).toBe(LAB_MISSIONS.length);
    for (const m of LAB_MISSIONS) {
      expect(others.has(m.id), m.id).toBe(false);
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
      expect(m.plan?.maxExamined, m.id).toBeDefined();
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
    }
  });

  for (const m of LAB_MISSIONS) {
    for (const d of ["postgres", "oracle"] as const) {
      it(`${m.id} (${d}): the slow starter has the right rows and too much work, the fix passes`, async () => {
        expect((await expectedFor(db, m, d))!.rows.length).toBeGreaterThan(0);
        const slow = await evaluate(db, m, m.starter![d]!, d);
        expect(slow.planProblems?.join(" "), slow.reason).toMatch(/examined/);
        const fast = await evaluate(db, m, m.solution[d], d);
        expect(fast.reason).toBeUndefined();
        expect(fast.work!.examined).toBeLessThan(slow.work!.examined / 20);
        expect(fast.work!.buffers).toBeLessThan(slow.work!.buffers);
      });
    }
    it(`${m.id}: a half fix does not pass`, async () => {
      const v = await evaluate(db, m, HALF_FIX[m.id], "postgres");
      expect(v.correct).toBe(false);
      expect(v.planProblems?.length, v.reason).toBeGreaterThan(0);
    });
    it(`${m.id}: copying the answer into a small table does not pass`, async () => {
      const copy = `CREATE TABLE lab_copy AS ${m.starter!.postgres};\nSELECT * FROM lab_copy`;
      expect((await evaluate(db, m, copy, "postgres")).correct).toBe(false);
    });
  }

  it("page: the index alone also passes, because the planner can then stop after 20 buyers", async () => {
    const m = mission("lab-page");
    const sql = `CREATE INDEX i ON lab_orders (buyer_id);\n${m.starter!.postgres}`;
    expect((await evaluate(db, m, sql, "postgres")).reason).toBeUndefined();
  });

  it("the PostgreSQL partial index is an accepted answer for the queue", async () => {
    const m = mission("lab-queue");
    const sql = `CREATE INDEX q ON lab_jobs (created_at) WHERE status = 'pending';\n${m.starter!.postgres}`;
    expect((await evaluate(db, m, sql, "postgres")).reason).toBeUndefined();
  });
});
