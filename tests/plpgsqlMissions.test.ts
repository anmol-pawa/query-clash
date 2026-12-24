import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { ALL_MISSIONS } from "@/content/chapters";
import { DIALECT_MISSIONS } from "@/content/chapters/dialects";
import { FIX_MISSIONS } from "@/content/chapters/fix";
import { PLPGSQL_MISSIONS, PLPGSQL_NAIVE, PLSQL_FORMS } from "@/content/chapters/plpgsql";
import { PRACTICE_MISSIONS } from "@/content/chapters/practice";
import { CODEX } from "@/content/codex";
import { evaluate, expectedFor, resetDatabase } from "@/lib/db/engine";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
  await resetDatabase(db);
});

const byId = (id: string) => PLPGSQL_MISSIONS.find((m) => m.id === id)!;
/** The mission with its hidden rows made visible. */
const full = (id: string) => ({ ...byId(id), id: `${id}#full`, setup: `${byId(id).setup}\n${byId(id).hidden}` });
const rows = async (m: ReturnType<typeof byId>) => (await expectedFor(db, m, "postgres"))!.rows.map((r) => r.map(String).join(":"));
const run = (id: string, sql: string) => evaluate(db, byId(id), sql, "postgres");

describe("K4a PL/pgSQL missions", () => {
  it("has five unique ids with hints, codex entries and a PL/SQL counterpart", () => {
    const others = new Set([...ALL_MISSIONS, ...FIX_MISSIONS, ...PRACTICE_MISSIONS, ...DIALECT_MISSIONS].map((m) => m.id));
    expect(new Set(PLPGSQL_MISSIONS.map((m) => m.id)).size).toBe(5);
    for (const m of PLPGSQL_MISSIONS) {
      expect(others.has(m.id)).toBe(false);
      expect(m.hints.length).toBeGreaterThanOrEqual(3);
      expect(m.check).toBeTruthy();
      expect(m.hidden).toBeTruthy();
      expect(PLSQL_FORMS[m.id], m.id).toBeTruthy();
      for (const c of m.codex) expect(CODEX.some((e) => e.id === c), c).toBe(true);
    }
  });

  for (const m of PLPGSQL_MISSIONS) {
    it(`${m.id}: the reference passes, doing nothing and the naive code fail`, async () => {
      const ok = await run(m.id, m.solution.postgres);
      expect(ok.correct, ok.reason).toBe(true);
      expect((await run(m.id, "SELECT 1")).correct).toBe(false);
      for (const x of [m, full(m.id)]) {
        const naive = await evaluate(db, x, PLPGSQL_NAIVE[m.id], "postgres");
        expect(naive.run.ok, naive.run.ok ? "" : naive.run.error.message).toBe(true);
        expect(naive.correct, `naive fails on ${x.id}`).toBe(false);
      }
    });
  }

  it("expected rows, hidden data included", async () => {
    expect(await rows(full("pp-function"))).toEqual(["1:25.5", "2:12", "3:0", "4:5", "5:0"]);
    expect(await rows(full("pp-exception"))).toEqual(["1:added", "2:added", "3:duplicate", "4:invalid", "5:duplicate", "6:invalid", "7:added", "8:invalid"]);
    // the unchanged save (Ben 200 → 200), the NULL → NULL save and the rename are not logged
    expect(await rows(full("pp-audit"))).toEqual(["1:100:120", "1:120:null", "2:200:250", "2:250:200", "3:null:90"]);
    expect(await rows(byId("pp-cursor"))).toEqual(["1:4", "2:5", "3:1", "4:0"]);
    expect(await rows(full("pp-cursor"))).toEqual(["0:1", "1:4", "2:5", "3:3", "4:2", "5:1", "6:0"]);
    expect(await rows(full("pp-guard"))).toEqual([
      "1:lamp:sold:2",
      "2:lamp:refused:2",
      "3:lamp:sold:0",
      "4:desk:sold:1",
      "5:desk:refused:1",
      "6:desk:sold:0",
      "7:lamp:refused:0",
      "8:desk:refused:0",
    ]);
  });

  it("accepts an explicit cursor and a locking-read guard", async () => {
    const cursor = await run(
      "pp-cursor",
      `CREATE PROCEDURE pp_allocate(p_stock integer) LANGUAGE plpgsql AS $$
DECLARE
  c CURSOR FOR SELECT id, qty FROM pp_backorders ORDER BY id FOR UPDATE;
  r record;
  v_left integer := p_stock;
BEGIN
  OPEN c;
  LOOP
    FETCH c INTO r;
    EXIT WHEN NOT FOUND;
    UPDATE pp_backorders SET filled = LEAST(r.qty, v_left) WHERE CURRENT OF c;
    v_left := v_left - LEAST(r.qty, v_left);
  END LOOP;
  CLOSE c;
END $$;`,
    );
    expect(cursor.correct, cursor.reason).toBe(true);
    const guard = await run(
      "pp-guard",
      `CREATE FUNCTION g() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v integer;
BEGIN
  SELECT qty INTO v FROM pp_stock WHERE sku = NEW.sku FOR UPDATE;
  IF v < NEW.qty THEN RAISE EXCEPTION 'short'; END IF;
  UPDATE pp_stock SET qty = v - NEW.qty WHERE sku = NEW.sku;
  RETURN NEW;
END $$;
CREATE TRIGGER g BEFORE INSERT ON pp_sales FOR EACH ROW EXECUTE FUNCTION g();`,
    );
    expect(guard.correct, guard.reason).toBe(true);
  });

  it("leaves nothing behind: the same function can be created again", async () => {
    const m = byId("pp-function");
    expect((await run(m.id, m.solution.postgres)).correct).toBe(true);
    expect((await run(m.id, m.solution.postgres)).correct).toBe(true);
  });
});
