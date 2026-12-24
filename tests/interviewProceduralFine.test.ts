import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { QUESTIONS } from "@/content/interview";
import { PROCEDURAL_FINE } from "@/content/interview/proceduralFine";
import { answerText } from "@/game/engine/interview";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
});
beforeEach(async () => {
  await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE TABLE t (id INTEGER); CREATE TABLE log (n SERIAL, what TEXT)");
});

const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const ans = (id: string) => answerText(byId[id]);
const column = async (sql: string) => (await db.query<{ v: unknown }>(sql)).rows.map((r) => r.v);
const count = async (table: string) => (await column(`SELECT COUNT(*)::int AS v FROM ${table}`))[0];
/** A trigger function that records which trigger fired. */
const NOTE = "CREATE FUNCTION note() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO log(what) VALUES (TG_WHEN || ' ' || TG_LEVEL); RETURN NEW; END $$;";
const trigger = (name: string, when: string, level: string) => `CREATE TRIGGER ${name} ${when} UPDATE ON t FOR EACH ${level} EXECUTE FUNCTION note();`;

describe("K4b stored-code questions", () => {
  it("adds twelve questions to the bank", () => {
    expect(PROCEDURAL_FINE).toHaveLength(12);
    for (const q of PROCEDURAL_FINE) expect(byId[q.id], q.id).toBeTruthy();
  });

  it("a BEFORE row trigger returning NULL skips the row without an error", async () => {
    await db.exec("CREATE FUNCTION skip() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$; CREATE TRIGGER s BEFORE INSERT ON t FOR EACH ROW EXECUTE FUNCTION skip(); INSERT INTO t VALUES (1)");
    expect(await count("t")).toBe(0);
    expect(ans("plfine-before-null")).toMatch(/silently skipped/);
  });

  it("counts firings for an UPDATE that matches nothing", async () => {
    await db.exec(NOTE + trigger("a", "AFTER", "ROW") + trigger("b", "AFTER", "STATEMENT") + "UPDATE t SET id = 1");
    expect(byId["plfine-zero-rows"]).toMatchObject({ answer: await count("log") });
  });

  it("fires in the stated order", async () => {
    await db.exec("INSERT INTO t VALUES (1);" + NOTE + trigger("a", "AFTER", "STATEMENT") + trigger("b", "AFTER", "ROW") + trigger("c", "BEFORE", "ROW") + trigger("d", "BEFORE", "STATEMENT") + "UPDATE t SET id = 2");
    const fired = (await column("SELECT what AS v FROM log ORDER BY n")).map((w) => `${String(w).replace("ROW", "row").replace("STATEMENT", "statement")} trigger`);
    expect(byId["plfine-firing-order"]).toMatchObject({ steps: fired });
  });

  it("rolls back only the block that caught the error", async () => {
    await db.exec("DO $$ BEGIN INSERT INTO t VALUES (1); BEGIN INSERT INTO t VALUES (2); RAISE EXCEPTION 'x'; EXCEPTION WHEN raise_exception THEN NULL; END; INSERT INTO t VALUES (3); END $$");
    expect(byId["plfine-subtransaction"]).toMatchObject({ answer: await count("t") });
  });

  it("SELECT INTO without STRICT: no row gives NULL, two rows give the first", async () => {
    await db.exec(
      "DO $$ DECLARE v integer := 9; BEGIN SELECT id INTO v FROM t; INSERT INTO log(what) VALUES (coalesce(v::text,'null') || ':' || FOUND::text); INSERT INTO t VALUES (7),(8); SELECT id INTO v FROM t ORDER BY id; INSERT INTO log(what) VALUES (v::text); END $$",
    );
    expect(await column("SELECT what AS v FROM log ORDER BY n")).toEqual(["null:false", "7"]);
    expect(ans("plfine-into-none")).toMatch(/set to NULL/);
    expect(ans("plfine-into-many")).toMatch(/first row/);
  });

  it("a trigger error undoes the whole statement", async () => {
    await db.exec("CREATE FUNCTION stop3() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id = 3 THEN RAISE EXCEPTION 'no'; END IF; RETURN NEW; END $$; CREATE TRIGGER s BEFORE INSERT ON t FOR EACH ROW EXECUTE FUNCTION stop3()");
    await expect(db.exec("INSERT INTO t VALUES (1),(2),(3)")).rejects.toThrow();
    expect(await count("t")).toBe(0);
    expect(ans("plfine-trigger-error")).toBe("False");
  });

  it("audit rows roll back with the transaction", async () => {
    await db.exec("INSERT INTO t VALUES (1);" + NOTE + trigger("a", "AFTER", "ROW") + "BEGIN; UPDATE t SET id = 2; ROLLBACK");
    expect(await count("log")).toBe(0);
    expect(ans("plfine-audit-rollback")).toBe("False");
  });

  it("keys the Oracle and judgement questions", () => {
    expect(ans("plfine-mutating")).toMatch(/ORA-04091/);
    expect(ans("plfine-oracle-dml-function")).toBe("False");
    expect(ans("plfine-oracle-no-data")).toMatch(/NO_DATA_FOUND/);
    expect(ans("plfine-slow-loop")).toMatch(/set-based/);
  });
});
