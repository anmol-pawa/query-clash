/**
 * Rule-based grader for "design the schema" drills. The player's CREATE TABLE
 * script runs in a throwaway schema on PGlite, the catalog is read back, and a
 * list of structural checks (tables, keys, foreign keys, junction tables,
 * indexes, constraints, triggers, partitioning, row-level security) is evaluated against it. Names are matched through alias lists so
 * `follows`, `follow` and `user_follows` all count.
 */
import type { PGlite } from "@electric-sql/pglite";

export interface TableInfo {
  name: string;
  /** `type` is the SQL type name; a domain is reported as its base type. */
  columns: { name: string; notNull: boolean; type: string }[];
  pk: string[];
  /** Unique constraints and unique indexes (PK excluded), by column list. */
  uniques: string[][];
  fks: { columns: string[]; refTable: string; refColumns: string[] }[];
  /** Every index (PK, unique and exclusion-backed included) with its column order. */
  indexes: { columns: string[]; unique: boolean; partial: boolean; method: string }[];
  /** User triggers (internal foreign-key triggers excluded). */
  triggers: { constraint: boolean; deferred: boolean; insert: boolean; update: boolean; delete: boolean }[];
  exclusions: number;
  checks: number;
  /** Set for a partitioned parent; an expression in the key is reported as "?". */
  partition: { strategy: "range" | "list" | "hash"; columns: string[] } | null;
  /** Direct partitions. */
  partitions: number;
  rls: { enabled: boolean; forced: boolean; policies: { permissive: boolean; using: string | null; check: string | null }[] };
}
export interface SchemaInfo {
  tables: TableInfo[];
  /** Outcome of each `rejects` and `onePer` check, by label (probed while the scratch schema exists). */
  probes: Record<string, boolean>;
}

export type Check =
  | { kind: "table"; label: string; names: string[] }
  | { kind: "pk"; label: string; table: string }
  | { kind: "fk"; label: string; from: string; to: string }
  /** Composite key over the two foreign keys (PK or unique), so a pair cannot repeat. */
  | { kind: "junction"; label: string; table: string; refs: [string, string] }
  /** A unique constraint/index whose columns are exactly one of the alias lists, and none matching a `not` list. */
  | { kind: "unique"; label: string; table: string; columns: string[][]; not?: string[][] }
  /** A foreign key to `to` that carries the tenant column on both sides, so a row cannot cross tenants. */
  | { kind: "tenantFk"; label: string; from: string; to: string; tenant: string[] }
  /**
   * Row-level security is enabled and forced, and every permissive policy expression names the tenant column and
   * reads something from the session or a lookup. The expressions are not evaluated.
   */
  | { kind: "rls"; label: string; table: string; tenant: string[] }
  /** Partitioned BY RANGE on exactly one of the `columns` aliases. */
  | { kind: "rangePartitioned"; label: string; table: string; columns: string[] }
  | { kind: "hasPartition"; label: string; table: string }
  /** The column (any alias) has exactly this catalog type name. */
  | { kind: "typed"; label: string; table: string; columns: string[]; type: "timestamp with time zone" | "jsonb" }
  /** An index led by one of `leading` and, if `then` is given, followed by one of those (PK and unique indexes count). */
  | { kind: "index"; label: string; table: string; leading: string[]; then?: string[] }
  /**
   * The table's CHECK constraints must refuse every `bad` row and accept the `good` one. Values line up with
   * `columns` (one alias group per column). Probing values means any correct spelling of the rule passes,
   * including one implied by several constraints together.
   */
  | { kind: "rejects"; label: string; table: string; columns: string[][]; bad: number[][]; good: number[] }
  | { kind: "exclusion"; label: string; table: string }
  /**
   * A partial UNIQUE index on exactly the `key` column whose predicate holds for every `live` status and for
   * no `done` one: at most one live row per key. Column lists are aliases.
   */
  | { kind: "onePer"; label: string; table: string; key: string[]; status: string[]; live: string[]; done: string[] }
  /** The column (any alias) exists and allows NULL. */
  | { kind: "nullable"; label: string; table: string; columns: string[] }
  /** The column (any alias) is an integer, numeric or money type, never floating point. */
  | { kind: "exact"; label: string; table: string; columns: string[] }
  /** A GiST or SP-GiST index, or an index led by one of the `cells` columns (geohash, grid cell). */
  | { kind: "spatial"; label: string; table: string; cells: string[] }
  /** A constraint trigger on INSERT that is INITIALLY DEFERRED (its body is not inspected). */
  | { kind: "deferredTrigger"; label: string; table: string }
  /** Ordinary triggers cover both UPDATE and DELETE (their bodies are not inspected). */
  | { kind: "appendOnly"; label: string; table: string }
  /** Columns that must be NOT NULL: one alias group per column (any alias in the group counts). */
  | { kind: "notNull"; label: string; table: string; columns: string[][] };

export interface SchemaSpec {
  id: string;
  /** Logical table key -> accepted names. */
  tables: Record<string, string[]>;
  checks: Check[];
}

export interface CheckResult {
  label: string;
  ok: boolean;
  /** Why it failed; absent when it passed. */
  detail?: string;
}
export interface SchemaGrade {
  ok: boolean;
  error?: string;
  results: CheckResult[];
  passed: number;
  total: number;
}

let counter = 0;

const norm = (s: string) => s.toLowerCase();
const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;
const findTable = <T extends { name: string }>(tables: T[], spec: SchemaSpec, key: string): T | undefined => {
  const names = (spec.tables[key] ?? [key]).map(norm);
  return tables.find((t) => names.includes(norm(t.name)));
};

/** A probe value as text for `type`: a uuid column gets a distinct uuid per number. */
const literal = (n: number, type: string) =>
  type === "uuid" ? `00000000-0000-0000-0000-${String(Number(n)).padStart(12, "0")}` : String(Number(n));

/** True when the table's CHECK constraints over the named columns refuse `bad` and accept `good`. */
async function probeChecks(db: PGlite, oid: number, check: Extract<Check, { kind: "rejects" }>): Promise<boolean> {
  const attrs = await db.query<{ attnum: number; attname: string; type: string }>(
    `SELECT attnum::int, attname, format_type(atttypid, atttypmod) AS type FROM pg_attribute
     WHERE attrelid = $1 AND attnum > 0 AND NOT attisdropped`,
    [oid],
  );
  const cols = check.columns.map((group) => attrs.rows.find((a) => group.map(norm).includes(norm(a.attname))));
  if (cols.some((c) => !c)) return false;
  const found = cols as { attnum: number; attname: string; type: string }[];
  const cons = await db.query<{ expr: string; conkey: number[] | null }>(
    `SELECT pg_get_expr(conbin, conrelid) AS expr, conkey::int[] AS conkey FROM pg_constraint WHERE conrelid = $1 AND contype = 'c'`,
    [oid],
  );
  // Only constraints that depend on nothing but the probed columns can be evaluated.
  const usable = cons.rows.filter((c) => (c.conkey ?? []).length > 0 && c.conkey!.every((n) => found.some((f) => f.attnum === n)));
  const refuses = async (values: number[]) => {
    const row = found.map((f, i) => `'${literal(values[i], f.type)}'::${f.type} AS ${ident(f.attname)}`).join(", ");
    for (const c of usable) {
      // A CHECK is violated only when it is FALSE; NULL (unknown) lets the row in.
      const r = await db.query<{ ok: boolean | null }>(`SELECT (${c.expr}) AS ok FROM (SELECT ${row}) AS probe`);
      if (r.rows[0].ok === false) return true;
    }
    return false;
  };
  for (const row of check.bad) if (!(await refuses(row))) return false;
  return !(await refuses(check.good));
}

/** True when some partial unique index on the key column covers exactly the live statuses. */
async function probeOnePer(db: PGlite, oid: number, check: Extract<Check, { kind: "onePer" }>): Promise<boolean> {
  const attrs = await db.query<{ attnum: number; attname: string; type: string }>(
    `SELECT attnum::int, attname, format_type(atttypid, atttypmod) AS type FROM pg_attribute
     WHERE attrelid = $1 AND attnum > 0 AND NOT attisdropped`,
    [oid],
  );
  const column = (aliases: string[]) => attrs.rows.find((a) => aliases.map(norm).includes(norm(a.attname)));
  const key = column(check.key);
  const status = column(check.status);
  if (!key || !status) return false;
  const idx = await db.query<{ pred: string }>(
    `SELECT pg_get_expr(indpred, indrelid) AS pred FROM pg_index
     WHERE indrelid = $1 AND indisunique AND indpred IS NOT NULL AND indnkeyatts = 1 AND indkey[0] = $2`,
    [oid, key.attnum],
  );
  // The predicate is evaluated on a one-row stand-in holding a non-null key and a status value.
  const sample = key.type === "uuid" ? "00000000-0000-0000-0000-000000000001" : "1";
  for (const { pred } of idx.rows) {
    const holds = async (value: string) => {
      const r = await db.query<{ ok: boolean | null }>(
        `SELECT (${pred}) AS ok FROM (SELECT '${sample}'::${key.type} AS ${ident(key.attname)}, '${value.replace(/'/g, "''")}'::${status.type} AS ${ident(status.attname)}) AS probe`,
      );
      return r.rows[0].ok === true;
    };
    try {
      let good = true;
      for (const v of check.live) good = good && (await holds(v));
      for (const v of check.done) good = good && !(await holds(v));
      if (good) return true;
    } catch {
      // The predicate needs another column, or the status type lacks a value: not the rule asked for.
    }
  }
  return false;
}

/** Run `ddl` in a scratch schema and read the catalog back (probing `spec`'s value rules). Throws on SQL errors. */
export async function introspect(db: PGlite, ddl: string, spec?: SchemaSpec): Promise<SchemaInfo> {
  const schema = `sd_${Date.now().toString(36)}_${counter++}`;
  await db.exec(`CREATE SCHEMA ${schema}`);
  try {
    await db.exec(`SET search_path TO ${schema}, public`);
    // Only the player's tables should be visible: shadow nothing from public.
    await db.exec(ddl);
    const tables = await db.query<{ oid: number; relname: string }>(
      `SELECT c.oid::int AS oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1 AND c.relkind IN ('r','p') ORDER BY c.relname`,
      [schema],
    );
    const oidName = new Map(tables.rows.map((t) => [t.oid, t.relname]));
    const out: TableInfo[] = [];
    for (const t of tables.rows) {
      const cols = await db.query<{ attnum: number; attname: string; attnotnull: boolean; type: string }>(
        `SELECT a.attnum::int, a.attname, a.attnotnull,
                CASE WHEN t.typtype = 'd' THEN format_type(t.typbasetype, t.typtypmod) ELSE format_type(a.atttypid, a.atttypmod) END AS type
         FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
         WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`,
        [t.oid],
      );
      const byNum = new Map(cols.rows.map((c) => [c.attnum, c.attname]));
      const names = (nums: number[] | null) => (nums ?? []).map((n) => byNum.get(n) ?? "?");
      const cons = await db.query<{ contype: string; conkey: number[] | null; confrelid: number; confkey: number[] | null }>(
        `SELECT contype, conkey::int[] AS conkey, confrelid::int AS confrelid, confkey::int[] AS confkey
         FROM pg_constraint WHERE conrelid = $1`,
        [t.oid],
      );
      const idx = await db.query<{ cols: number[]; indisunique: boolean; indisprimary: boolean; partial: boolean; method: string }>(
        `SELECT i.indkey::int2[]::int[] AS cols, i.indisunique, i.indisprimary, i.indpred IS NOT NULL AS partial, am.amname AS method
         FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_am am ON am.oid = c.relam
         WHERE i.indrelid = $1`,
        [t.oid],
      );
      // tgtype bits: 4 INSERT, 8 DELETE, 16 UPDATE.
      const trg = await db.query<{ tgtype: number; constraint: boolean; deferred: boolean }>(
        `SELECT tgtype::int, tgconstraint <> 0 AS "constraint", tginitdeferred AS deferred
         FROM pg_trigger WHERE tgrelid = $1 AND NOT tgisinternal AND tgenabled <> 'D'`,
        [t.oid],
      );
      const pk = cons.rows.find((c) => c.contype === "p");
      const refCols = async (relid: number, nums: number[] | null) => {
        const r = await db.query<{ attnum: number; attname: string }>(
          `SELECT attnum::int, attname FROM pg_attribute WHERE attrelid = $1`,
          [relid],
        );
        const m = new Map(r.rows.map((x) => [x.attnum, x.attname]));
        return (nums ?? []).map((n) => m.get(n) ?? "?");
      };
      const fks: TableInfo["fks"] = [];
      for (const c of cons.rows.filter((x) => x.contype === "f")) {
        fks.push({
          columns: names(c.conkey),
          refTable: oidName.get(c.confrelid) ?? "?",
          refColumns: await refCols(c.confrelid, c.confkey),
        });
      }
      const part = await db.query<{ partstrat: string; attrs: number[] }>(
        `SELECT partstrat, partattrs::int2[]::int[] AS attrs FROM pg_partitioned_table WHERE partrelid = $1`,
        [t.oid],
      );
      const kids = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM pg_inherits WHERE inhparent = $1`, [t.oid]);
      const sec = await db.query<{ enabled: boolean; forced: boolean }>(
        `SELECT relrowsecurity AS enabled, relforcerowsecurity AS forced FROM pg_class WHERE oid = $1`,
        [t.oid],
      );
      const pol = await db.query<{ permissive: boolean; using: string | null; check: string | null }>(
        `SELECT polpermissive AS permissive, pg_get_expr(polqual, polrelid) AS "using", pg_get_expr(polwithcheck, polrelid) AS "check"
         FROM pg_policy WHERE polrelid = $1`,
        [t.oid],
      );
      const strategies = { r: "range", l: "list", h: "hash" } as const;
      out.push({
        name: t.relname,
        partition: part.rows[0]
          ? { strategy: strategies[part.rows[0].partstrat as keyof typeof strategies], columns: names(part.rows[0].attrs) }
          : null,
        partitions: kids.rows[0].n,
        rls: { ...sec.rows[0], policies: pol.rows },
        columns: cols.rows.map((c) => ({ name: c.attname, notNull: c.attnotnull, type: c.type })),
        pk: pk ? names(pk.conkey) : [],
        uniques: idx.rows.filter((i) => i.indisunique && !i.indisprimary && !i.partial).map((i) => names(i.cols)),
        fks,
        indexes: idx.rows.map((i) => ({ columns: names(i.cols), unique: i.indisunique, partial: i.partial, method: i.method })),
        triggers: trg.rows.map((g) => ({
          constraint: g.constraint,
          deferred: g.deferred,
          insert: (g.tgtype & 4) !== 0,
          delete: (g.tgtype & 8) !== 0,
          update: (g.tgtype & 16) !== 0,
        })),
        exclusions: cons.rows.filter((c) => c.contype === "x").length,
        checks: cons.rows.filter((c) => c.contype === "c").length,
      });
    }
    const probes: Record<string, boolean> = {};
    for (const c of spec?.checks ?? []) {
      if (c.kind !== "rejects" && c.kind !== "onePer") continue;
      const t = findTable(tables.rows.map((x) => ({ name: x.relname, oid: x.oid })), spec!, c.table);
      probes[c.label] = !t ? false : c.kind === "rejects" ? await probeChecks(db, t.oid, c) : await probeOnePer(db, t.oid, c);
    }
    return { tables: out, probes };
  } finally {
    await db.exec(`RESET search_path`);
    await db.exec(`DROP SCHEMA ${schema} CASCADE`);
  }
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Does a policy expression tie the tenant column to something known about the session? */
function scopesTenant(expr: string, tenant: string[]): boolean {
  const code = expr.replace(/'(?:[^']|'')*'/g, "''").toLowerCase();
  const namesColumn = tenant.some((c) => new RegExp(`\\b${norm(c)}\\b`).test(code));
  return namesColumn && /\b(current_user|session_user|current_role|select)\b|\w+\s*\(/.test(code);
}

/** Why the table's row-level security does not isolate tenants, or null when it does. */
function rlsProblem(t: TableInfo, tenant: string[]): string | null {
  if (!t.rls.enabled) return `${t.name} does not have row-level security enabled.`;
  if (!t.rls.forced) return `${t.name} needs FORCE ROW LEVEL SECURITY: without it the table owner skips every policy.`;
  const permissive = t.rls.policies.filter((p) => p.permissive);
  if (!permissive.length) return `${t.name} has no permissive policy, so no ordinary role can see any row.`;
  // Permissive policies are OR-ed together: one loose policy opens the table.
  const loose = permissive.some((p) => [p.using, p.check].some((e) => e !== null && !scopesTenant(e, tenant)));
  return loose ? `A policy on ${t.name} does not restrict ${tenant[0]} to the session's tenant.` : null;
}

/** Evaluate every check of `spec` against an introspected schema. */
export function checkSchema(info: SchemaInfo, spec: SchemaSpec): SchemaGrade {
  const find = (key: string) => findTable(info.tables, spec, key);
  const results: CheckResult[] = spec.checks.map((c): CheckResult => {
    const fail = (detail: string): CheckResult => ({ label: c.label, ok: false, detail });
    const pass: CheckResult = { label: c.label, ok: true };
    if (c.kind === "table") {
      return info.tables.some((t) => c.names.map(norm).includes(norm(t.name)))
        ? pass
        : fail(`No table named ${c.names.join(" / ")}.`);
    }
    const own = c.kind === "fk" || c.kind === "tenantFk" ? c.from : c.table;
    const t = find(own);
    if (!t) return fail(`Table "${own}" is missing.`);
    switch (c.kind) {
      case "pk":
        return t.pk.length ? pass : fail(`${t.name} has no PRIMARY KEY.`);
      case "fk": {
        const to = find(c.to);
        if (!to) return fail(`Table "${c.to}" is missing.`);
        return t.fks.some((f) => f.refTable === to.name)
          ? pass
          : fail(`${t.name} has no FOREIGN KEY to ${to.name}.`);
      }
      case "junction": {
        const [a, b] = c.refs.map((r) => find(r));
        if (!a || !b) return fail("A referenced table is missing.");
        const fa = t.fks.find((f) => f.refTable === a.name);
        const fb = t.fks.find((f) => f.refTable === b.name && f !== fa);
        if (!fa || !fb) return fail(`${t.name} needs a foreign key to both ${a.name} and ${b.name}.`);
        const cols = [...fa.columns, ...fb.columns];
        const keyed = [t.pk, ...t.uniques].some((k) => k.length > 0 && sameSet(k, cols));
        return keyed ? pass : fail(`${t.name}'s key must be exactly (${cols.join(", ")}) so a pair cannot repeat.`);
      }
      case "unique": {
        const keys = [t.pk, ...t.uniques];
        const has = (lists: string[][]) => keys.some((k) => lists.some((alias) => sameSet(k.map(norm), alias.map(norm))));
        if (c.not && has(c.not)) return fail(`${t.name} has a UNIQUE key on (${c.not[0].join(", ")}) alone, which is too strict.`);
        return has(c.columns)
          ? pass
          : fail(`${t.name} needs a UNIQUE constraint on ${c.columns.map((a) => `(${a.join(", ")})`).join(" or ")}.`);
      }
      case "tenantFk": {
        const to = find(c.to);
        if (!to) return fail(`Table "${c.to}" is missing.`);
        const tenant = c.tenant.map(norm);
        return t.fks.some(
          (f) => f.refTable === to.name && f.columns.some((col, i) => tenant.includes(norm(col)) && tenant.includes(norm(f.refColumns[i]))),
        )
          ? pass
          : fail(`${t.name} needs a foreign key to ${to.name} on (${c.tenant[0]}, ...), so it cannot point into another tenant.`);
      }
      case "rls": {
        const problem = rlsProblem(t, c.tenant);
        return problem ? fail(problem) : pass;
      }
      case "rangePartitioned":
        return t.partition?.strategy === "range" && t.partition.columns.length === 1 && c.columns.map(norm).includes(norm(t.partition.columns[0]))
          ? pass
          : fail(`${t.name} is not partitioned BY RANGE (${c.columns[0]}), so old data can only be removed with a bulk DELETE.`);
      case "hasPartition":
        return t.partitions > 0 ? pass : fail(`${t.name} has no partitions, so an INSERT has nowhere to go and fails.`);
      case "typed": {
        const col = t.columns.find((x) => c.columns.map(norm).includes(norm(x.name)));
        return col?.type === c.type ? pass : fail(col ? `${t.name}.${col.name} is ${col.type}; use ${c.type}.` : `${t.name} has no ${c.columns[0]} column.`);
      }
      case "index": {
        const lead = c.leading.map(norm);
        const next = c.then?.map(norm);
        return t.indexes.some((i) => !i.partial && lead.includes(norm(i.columns[0] ?? "")) && (!next || next.includes(norm(i.columns[1] ?? ""))))
          ? pass
          : fail(
              next
                ? `${t.name} has no index on (${c.leading[0]}, ${c.then![0]}), so reading one page means sorting or scanning.`
                : `${t.name} has no index led by ${c.leading.join(" / ")}, so that lookup scans the table.`,
            );
      }
      case "rejects":
        return info.probes[c.label] ? pass : fail(`${t.name}'s CHECK constraints do not enforce this rule.`);
      case "onePer":
        return info.probes[c.label]
          ? pass
          : fail(`${t.name} needs a partial UNIQUE index on (${c.key[0]}) WHERE ${c.status[0]} IN (${c.live.map((v) => `'${v}'`).join(", ")}).`);
      case "nullable": {
        const col = t.columns.find((x) => c.columns.map(norm).includes(norm(x.name)));
        return col && !col.notNull && !t.pk.includes(col.name) ? pass : fail(`${t.name}.${c.columns[0]} should exist and allow NULL.`);
      }
      case "exact": {
        const col = t.columns.find((x) => c.columns.map(norm).includes(norm(x.name)));
        return col && /^(smallint|integer|bigint|money|numeric(\(.*\))?)$/.test(col.type)
          ? pass
          : fail(col ? `${t.name}.${col.name} is ${col.type}; use integer minor units or numeric.` : `${t.name} has no ${c.columns[0]} column.`);
      }
      case "spatial": {
        const cells = c.cells.map(norm);
        return t.indexes.some((i) => i.method === "gist" || i.method === "spgist" || cells.includes(norm(i.columns[0] ?? "")))
          ? pass
          : fail(`${t.name} has no spatial index (GiST) or grid-cell index, so finding nearby rows scans every position.`);
      }
      case "deferredTrigger":
        return t.triggers.some((g) => g.constraint && g.deferred && g.insert)
          ? pass
          : fail(`${t.name} has no CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED on INSERT.`);
      case "appendOnly": {
        const plain = t.triggers.filter((g) => !g.constraint);
        return plain.some((g) => g.update) && plain.some((g) => g.delete) ? pass : fail(`${t.name} has no trigger covering both UPDATE and DELETE.`);
      }
      case "exclusion":
        return t.exclusions > 0 ? pass : fail(`${t.name} has no EXCLUDE constraint.`);
      case "notNull": {
        const missing = c.columns.filter((group) => {
          const found = t.columns.find((x) => group.map(norm).includes(norm(x.name)));
          return !found || (!found.notNull && !t.pk.map(norm).includes(norm(found.name)));
        });
        return missing.length
          ? fail(`${t.name}.${missing.map((g) => g[0]).join(", ")} should be NOT NULL.`)
          : pass;
      }
    }
  });
  const passed = results.filter((r) => r.ok).length;
  return { ok: passed === results.length, results, passed, total: results.length };
}

/** Run the player's script and grade it. SQL errors come back as `error`. */
export async function gradeSchema(db: PGlite, ddl: string, spec: SchemaSpec): Promise<SchemaGrade> {
  try {
    return checkSchema(await introspect(db, ddl, spec), spec);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), results: [], passed: 0, total: spec.checks.length };
  }
}
