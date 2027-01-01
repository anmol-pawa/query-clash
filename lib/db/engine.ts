/**
 * The query engine. Pure async functions over a PGlite instance so the same
 * code runs in the browser worker and in the Node test suite.
 */
import type { PGlite } from "@electric-sql/pglite";
import { RESET_SQL, seedSql } from "@/content/schema";
import type { Mission } from "@/content/types";
import { isDirty } from "../dialect/concepts";
import { DialectError, NeedColumns } from "../dialect/errors";
import { Dialect, DialectHint, detectMismatch, lintOracle } from "../dialect/lint";
import { transpileOracle } from "../dialect/oracle";
import { splitStatements, tokenize } from "../sql/tokenize";
import { tutor } from "./errorTutor";
import { buffersTouched, checkPlan, needsRun, rowsExamined, type PlanNode } from "./planRules";

export type Cell = string | number | boolean | null;

export interface ResultSet {
  columns: string[];
  rows: Cell[][];
}

export interface SqlError {
  code?: string;
  message: string;
  title: string;
  explain: string;
  oracle?: string;
  mismatch: DialectHint[];
  position?: number;
}

export interface RunOk {
  ok: true;
  result: ResultSet | null;
  /** e.g. "UPDATE 3" for the last statement */
  command: string;
  statements: number;
  executed: string;
  notes: string[];
  ms: number;
}
export interface RunErr {
  ok: false;
  error: SqlError;
  executed?: string;
  notes: string[];
  ms: number;
}
export type RunResult = RunOk | RunErr;

export interface Verdict {
  run: RunResult;
  correct: boolean;
  reason?: string;
  expected?: ResultSet;
  /** Planner cost of the player's final SELECT vs the reference answer's. */
  cost?: { player: number; reference: number };
  plan?: string;
  /** Plan-graded missions: what was wrong with the plan (rows were right). */
  planProblems?: string[];
  /** Missions graded on work done: what the player's final query actually read. */
  work?: { examined: number; buffers: number };
  /** Set when the visible data matched but the hidden test case did not. */
  hidden?: { expected: ResultSet | null; actual: ResultSet | null };
}

type Db = PGlite;

let dirty = true;

export async function resetDatabase(db: Db): Promise<void> {
  await db.exec(RESET_SQL);
  await db.exec(seedSql());
  await db.exec("ANALYZE");
  dirty = false;
}

async function ensureClean(db: Db) {
  if (dirty) await resetDatabase(db);
}

export function markDirty() {
  dirty = true;
}

/* ---------------------------------------------------------------- values */

function normalize(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return String(v);
    const iso = v.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19).replace("T", " ");
  }
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return v;
  if (v instanceof Uint8Array) return "\\x" + Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("");
  if (Array.isArray(v)) return JSON.stringify(v);
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

const NUMERIC_OIDS = new Set([20, 21, 23, 700, 701, 1700]);

function toResultSet(r: { rows: unknown[]; fields: { name: string; dataTypeID: number }[] }, dialect: Dialect): ResultSet {
  const numeric = r.fields.map((f) => NUMERIC_OIDS.has(f.dataTypeID));
  return {
    columns: r.fields.map((f) => (dialect === "oracle" && /^[a-z_][a-z0-9_$#]*$/.test(f.name) ? f.name.toUpperCase() : f.name)),
    rows: (r.rows as unknown[][]).map((row) =>
      row.map((v, i) => {
        const n = normalize(v);
        if (numeric[i] && typeof n === "string" && n !== "" && !isNaN(Number(n))) return Number(n);
        return n;
      }),
    ),
  };
}

/* -------------------------------------------------------------- execution */

function sqlErrorFrom(e: unknown, dialect: Dialect, sql: string): SqlError {
  const mismatch = detectMismatch(sql, dialect);
  if (e instanceof DialectError) {
    return { code: e.code, message: e.message, title: "Not valid Oracle SQL", explain: e.hint, oracle: e.message, mismatch };
  }
  const err = e as { code?: string; message?: string; position?: string };
  const message = err.message ?? String(e);
  const t = tutor(err.code, message, dialect);
  return { code: err.code, message, title: t.title, explain: t.explain, oracle: t.oracle, mismatch, position: err.position ? Number(err.position) : undefined };
}

async function transpile(db: Db, sql: string) {
  const columns: Record<string, string[]> = {};
  for (let i = 0; i < 6; i++) {
    try {
      return transpileOracle(sql, { columns });
    } catch (e) {
      if (!(e instanceof NeedColumns)) throw e;
      const r = await db.query(e.probe);
      columns[e.probe] = r.fields.map((f) => f.name);
    }
  }
  throw new DialectError("ORA-EMU", "Query too complex to emulate", "Try simplifying nested PIVOT / CONNECT BY clauses.");
}

/** Run a script exactly as the player wrote it (after dialect translation). */
export async function runScript(db: Db, sql: string, dialect: Dialect): Promise<RunResult> {
  const t0 = performance.now();
  let executed = sql;
  let notes: string[] = [];
  if (!splitStatements(sql).length) {
    return { ok: false, error: { message: "Nothing to run", title: "Empty spell", explain: "Write a SQL statement first.", mismatch: [] }, notes, ms: 0 };
  }
  try {
    if (dialect === "oracle") {
      notes = lintOracle(sql);
      const tr = await transpile(db, sql);
      executed = tr.sql;
      notes = [...notes, ...tr.notes];
    }
    if (isDirty(sql)) dirty = true;
    const results = await db.exec(executed, { rowMode: "array" });
    const last = [...results].reverse().find((r) => r.fields.length > 0);
    const lastAny = results[results.length - 1];
    const stmtCount = splitStatements(executed).length;
    const lead = tokenize(splitStatements(executed).at(-1) ?? "")[0]?.u ?? "";
    const command = lastAny && !lastAny.fields.length && lastAny.affectedRows !== undefined ? `${lead} ${lastAny.affectedRows}` : lead;
    return {
      ok: true,
      result: last ? toResultSet(last as never, dialect) : null,
      command,
      statements: stmtCount,
      executed,
      notes,
      ms: performance.now() - t0,
    };
  } catch (e) {
    dirty = true; // a failed script may have left partial work behind
    try {
      await db.exec("ROLLBACK");
    } catch {
      /* no transaction open */
    }
    return { ok: false, error: sqlErrorFrom(e, dialect, sql), executed, notes, ms: performance.now() - t0 };
  }
}

function isReadOnly(sql: string): boolean {
  const lead = tokenize(sql)[0]?.u;
  return (lead === "SELECT" || lead === "WITH") && !isDirty(sql);
}

/** Run a mission attempt from a clean database: setup, player SQL, then the check query. */
async function runMission(db: Db, m: Mission, sql: string, dialect: Dialect): Promise<{ run: RunResult; observed: ResultSet | null; planTree?: PlanNode; planText?: string }> {
  await ensureClean(db);
  if (m.setup) {
    dirty = true;
    await db.exec(m.setup);
    if (m.plan) await db.exec("ANALYZE");
  }
  const run = await runScript(db, sql, dialect);
  if (!run.ok) return { run, observed: null };
  let observed = run.result;
  let planTree: PlanNode | undefined;
  let planText: string | undefined;
  if (m.plan) {
    const target = m.plan.query ?? splitStatements(run.executed).at(-1);
    if (target) {
      try {
        await db.exec("ANALYZE");
        // ANALYZE executes the statement, so only a read-only one is ever measured this way
        const measure = needsRun(m.plan) && isReadOnly(target);
        const options = measure ? "ANALYZE, BUFFERS, FORMAT JSON" : "FORMAT JSON";
        const j = await db.query<{ "QUERY PLAN": { Plan: PlanNode }[] }>(`EXPLAIN (${options}) ${target}`);
        planTree = j.rows[0]["QUERY PLAN"][0].Plan;
        const t = await db.query<{ "QUERY PLAN": string }>(`EXPLAIN ${target}`);
        planText = t.rows.map((r) => r["QUERY PLAN"]).join("\n");
      } catch {
        /* the player's last statement is not explainable (e.g. DDL only): no plan, graded as a miss below */
      }
    }
  }
  if (m.check) {
    dirty = true;
    try {
      const r = await db.query(m.check, [], { rowMode: "array" });
      observed = toResultSet(r as never, dialect);
    } catch (e) {
      return { run: { ok: false, error: sqlErrorFrom(e, dialect, sql), notes: run.notes, ms: run.ms }, observed: null };
    }
  }
  if (m.setup || m.check || isDirty(sql)) {
    try {
      await db.exec("ROLLBACK");
    } catch {
      /* ignore */
    }
  }
  return { run, observed, planTree, planText };
}

const expectedCache = new Map<string, ResultSet | null>();

export async function expectedFor(db: Db, m: Mission, dialect: Dialect): Promise<ResultSet | null> {
  const key = `${m.id}:${dialect}`;
  if (expectedCache.has(key)) return expectedCache.get(key)!;
  const { run, observed } = await runMission(db, m, m.solution[dialect], dialect);
  if (!run.ok) throw new Error(`Reference solution for ${m.id} (${dialect}) failed: ${run.error.message}\n${run.executed ?? ""}`);
  expectedCache.set(key, observed);
  return observed;
}

async function planCost(db: Db, sql: string): Promise<{ cost: number; text: string } | null> {
  const stmt = splitStatements(sql).at(-1);
  const lead = tokenize(stmt ?? "")[0]?.u;
  if (!stmt || (lead !== "SELECT" && lead !== "WITH")) return null;
  try {
    const j = await db.query<{ "QUERY PLAN": { Plan: { "Total Cost": number } }[] }>(`EXPLAIN (FORMAT JSON) ${stmt}`);
    const cost = j.rows[0]["QUERY PLAN"][0].Plan["Total Cost"];
    const t = await db.query<{ "QUERY PLAN": string }>(`EXPLAIN ${stmt}`);
    return { cost, text: t.rows.map((r) => r["QUERY PLAN"]).join("\n") };
  } catch {
    return null;
  }
}

/** Re-run the reference and the player's (already translated) SQL on the mission's hidden edge-case data. */
async function hiddenCase(db: Db, m: Mission, executed: string, dialect: Dialect) {
  const derived: Mission = { ...m, id: `${m.id}#hidden`, setup: `${m.setup ?? ""}\n${m.hidden}` };
  const expected = await expectedFor(db, derived, dialect);
  const { run, observed } = await runMission(db, derived, executed, "postgres");
  if (!run.ok) return { ok: false as const, reason: `Your query worked on the visible data but failed on a hidden test case: ${run.error.message}`, expected, actual: null };
  const cmp = compareResults(expected, observed, !!m.ordered);
  if (cmp.ok) return { ok: true as const };
  const rows = (r: ResultSet | null) => (r ? r.rows.slice(0, 3).map((x) => x.map((c) => (c === null ? "NULL" : String(c))).join(", ")).join(" | ") : "no result");
  return {
    ok: false as const,
    reason: `Passes the visible data, but fails a hidden test case with extra edge-case rows (ties, NULLs, gaps). ${cmp.reason ?? ""} Expected: ${rows(expected)}. Yours: ${rows(observed)}.`,
    expected,
    actual: observed,
  };
}

export async function evaluate(db: Db, m: Mission, sql: string, dialect: Dialect): Promise<Verdict> {
  const expected = await expectedFor(db, m, dialect);
  const { run, observed, planTree, planText } = await runMission(db, m, sql, dialect);
  if (!run.ok) return { run, correct: false, expected: expected ?? undefined };

  const cmp = compareResults(expected, observed, !!m.ordered);
  const work = m.plan && needsRun(m.plan) && planTree?.["Actual Loops"] !== undefined ? { examined: rowsExamined(planTree), buffers: buffersTouched(planTree) } : undefined;
  if (cmp.ok && m.plan) {
    const pv = planTree ? checkPlan(planTree, m.plan) : { ok: false, problems: ["There is no query plan to inspect: end your script with the SELECT the task asks for."] };
    if (!pv.ok) {
      return { run, correct: false, reason: `Right rows, wrong plan. ${m.plan.why} ${pv.problems.join(" ")}`, expected: expected ?? undefined, plan: planText, planProblems: pv.problems, work };
    }
  }
  if (cmp.ok && m.hidden) {
    const h = await hiddenCase(db, m, run.executed, dialect);
    if (!h.ok) return { run, correct: false, reason: h.reason, work, expected: expected ?? undefined, hidden: { expected: h.expected, actual: h.actual } };
  }
  let cost: Verdict["cost"];
  let plan: string | undefined;
  if (cmp.ok && !m.check) {
    const mine = await planCost(db, run.executed);
    const refSql = dialect === "oracle" ? (await transpile(db, m.solution.oracle)).sql : m.solution.postgres;
    const ref = await planCost(db, refSql);
    if (mine && ref) cost = { player: mine.cost, reference: ref.cost };
    plan = mine?.text;
  }
  return { run, correct: cmp.ok, reason: cmp.reason, expected: expected ?? undefined, cost, plan, work };
}

/* ------------------------------------------------------------- comparison */

function key(v: Cell): string {
  if (v === null) return "∅";
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  if (typeof v === "boolean") return v ? "true" : "false";
  const s = String(v).trim();
  if (s !== "" && !isNaN(Number(s)) && /^-?\d+(\.\d+)?$/.test(s)) return String(Math.round(Number(s) * 100) / 100);
  return s;
}

function rowKey(r: Cell[]) {
  return r.map(key).join("␟");
}

export function compareResults(expected: ResultSet | null, actual: ResultSet | null, ordered: boolean): { ok: boolean; reason?: string } {
  if (!expected) return { ok: true };
  if (!actual) return { ok: false, reason: "Your spell produced no result set. The target is a query result — end with a SELECT." };

  let act = actual;
  if (actual.columns.length !== expected.columns.length) {
    const projected = projectByName(expected, actual);
    if (!projected) {
      return { ok: false, reason: `The target has ${expected.columns.length} column${expected.columns.length === 1 ? "" : "s"} (${expected.columns.join(", ")}); your result has ${actual.columns.length}.` };
    }
    act = projected;
  }
  if (act.rows.length !== expected.rows.length) {
    return { ok: false, reason: `The target has ${expected.rows.length} row${expected.rows.length === 1 ? "" : "s"}; your result has ${act.rows.length}.` };
  }
  const tryMatch = (a: ResultSet) => {
    const e = expected.rows.map(rowKey);
    const g = a.rows.map(rowKey);
    if (ordered) {
      const i = e.findIndex((k, n) => k !== g[n]);
      return i < 0 ? null : i;
    }
    const es = [...e].sort();
    const gs = [...g].sort();
    const i = es.findIndex((k, n) => k !== gs[n]);
    return i < 0 ? null : i;
  };
  let bad = tryMatch(act);
  if (bad === null) return { ok: true };
  const byName = projectByName(expected, actual);
  if (byName && tryMatch(byName) === null) return { ok: true };

  if (ordered) {
    const sortedMatch = [...expected.rows.map(rowKey)].sort().join() === [...act.rows.map(rowKey)].sort().join();
    if (sortedMatch) return { ok: false, reason: "Right rows, wrong order. Check your ORDER BY (column, direction, tie-breakers)." };
    bad = bad ?? 0;
    return { ok: false, reason: `Row ${bad + 1} differs from the target.` };
  }
  return { ok: false, reason: "Same shape, but some values differ from the target. Compare your filters and calculations." };
}

function projectByName(expected: ResultSet, actual: ResultSet): ResultSet | null {
  const idx = expected.columns.map((c) => actual.columns.findIndex((a) => a.toLowerCase() === c.toLowerCase()));
  if (idx.some((i) => i < 0)) return null;
  return { columns: expected.columns, rows: actual.rows.map((r) => idx.map((i) => r[i])) };
}
