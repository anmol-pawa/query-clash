import type { Mission } from "../types";

/**
 * K3 Oracle track, batch a: five dialect pairs (DECODE and NULL, ROWNUM, ADD_MONTHS, CONNECT BY, row generators).
 * The two `solution` forms differ on purpose. Tables are prefixed `dx_`.
 * Oracle forms run through the repo's transpiler on PGlite, not on real Oracle.
 */
export const DIALECT_MISSIONS: Mission[] = [
  {
    id: "dx-decode-null",
    title: "Null Has a Name",
    taunt: "Some leads have no region. I wrote a branch for NULL and it has never once fired.",
    task: "`dx_leads(id, region)`; `region` is `'N'`, `'S'`, another code, or `NULL`. Return `id` and `label`: `'North'` for `N`, `'South'` for `S`, `'Unknown'` for `NULL`, otherwise `'Other'`. Order by `id`. In Oracle mode try `DECODE`.",
    setup:
      "CREATE TABLE dx_leads (id INTEGER PRIMARY KEY, region VARCHAR(2));\nINSERT INTO dx_leads VALUES (1,'N'),(2,'S'),(3,NULL),(4,'E');",
    hidden: "INSERT INTO dx_leads VALUES (5,NULL),(6,'W'),(7,'N');",
    solution: {
      postgres:
        "SELECT id,\n       CASE WHEN region IS NULL THEN 'Unknown'\n            WHEN region = 'N' THEN 'North'\n            WHEN region = 'S' THEN 'South'\n            ELSE 'Other' END AS label\nFROM dx_leads\nORDER BY id",
      oracle: "SELECT id, DECODE(region, NULL, 'Unknown', 'N', 'North', 'S', 'South', 'Other') AS label\nFROM dx_leads\nORDER BY id",
    },
    ordered: true,
    hints: [
      "`CASE region WHEN NULL` compares with `=`, and `region = NULL` is never true.",
      "In a searched `CASE`, test `region IS NULL`. Oracle's `DECODE` is the exception: it treats two `NULL`s as a match.",
      "PostgreSQL: `CASE WHEN region IS NULL THEN 'Unknown' WHEN region = 'N' …`. Oracle: `DECODE(region, NULL, 'Unknown', 'N', 'North', 'S', 'South', 'Other')`.",
    ],
    codex: ["null-functions", "case"],
    tables: ["dx_leads"],
  },
  {
    id: "dx-rownum",
    title: "Top Three, Both Ways",
    taunt: "I asked for the three biggest invoices. I got three random ones, very neatly sorted.",
    task: "`dx_invoices(id, amount)`. Return `id` and `amount` of the **three largest** invoices (ties broken by lower `id`), ordered by `amount` descending, then `id`. PostgreSQL has `LIMIT` and `FETCH FIRST`; in Oracle mode try the classic `ROWNUM` form.",
    setup:
      "CREATE TABLE dx_invoices (id INTEGER PRIMARY KEY, amount INTEGER NOT NULL);\nINSERT INTO dx_invoices VALUES (1,10),(2,20),(3,30),(4,90),(5,50),(6,90);",
    hidden: "INSERT INTO dx_invoices VALUES (7,70),(8,95);",
    solution: {
      postgres: "SELECT id, amount\nFROM dx_invoices\nORDER BY amount DESC, id\nLIMIT 3",
      oracle: "SELECT id, amount\nFROM (\n  SELECT id, amount FROM dx_invoices ORDER BY amount DESC, id\n)\nWHERE ROWNUM <= 3",
    },
    ordered: true,
    hints: [
      "Sort first, then cut. Check which of the two your query does first.",
      "Oracle assigns `ROWNUM` before the `ORDER BY` of the same query block, so the sort has to happen in a subquery.",
      "Oracle: `SELECT … FROM (SELECT … ORDER BY amount DESC, id) WHERE ROWNUM <= 3`, or `ORDER BY … FETCH FIRST 3 ROWS ONLY` (12c and later).",
    ],
    codex: ["top-n"],
    tables: ["dx_invoices"],
  },
  {
    id: "dx-add-months",
    title: "Six Calendar Months",
    taunt: "Contracts run six months. I added 180 days and legal would like a word.",
    task: "`dx_contracts(id, start_date)`. Return `id` and `end_date`, **six calendar months** after `start_date`, ordered by `id`. PostgreSQL uses interval arithmetic; in Oracle mode try `ADD_MONTHS`.",
    setup:
      "CREATE TABLE dx_contracts (id INTEGER PRIMARY KEY, start_date DATE NOT NULL);\nINSERT INTO dx_contracts VALUES (1,DATE '2026-01-15'),(2,DATE '2026-03-10'),(3,DATE '2026-08-31');",
    hidden: "INSERT INTO dx_contracts VALUES (4,DATE '2027-08-30'),(5,DATE '2026-11-05');",
    solution: {
      postgres: "SELECT id, CAST(start_date + INTERVAL '6 months' AS DATE) AS end_date\nFROM dx_contracts\nORDER BY id",
      oracle: "SELECT id, ADD_MONTHS(start_date, 6) AS end_date\nFROM dx_contracts\nORDER BY id",
    },
    ordered: true,
    hints: [
      "Months have different lengths, so no fixed number of days is right.",
      "Add a month interval (PostgreSQL) or call `ADD_MONTHS` (Oracle). A day that does not exist in the target month is pulled back to its last day.",
      "PostgreSQL: `CAST(start_date + INTERVAL '6 months' AS DATE)`. Oracle: `ADD_MONTHS(start_date, 6)`. They can differ: real Oracle also maps the last day of a month to the last day of the target month.",
    ],
    codex: ["date-literals", "dual"],
    tables: ["dx_contracts"],
  },
  {
    id: "dx-connect-by",
    title: "Everyone Under Bea",
    taunt: "Show me Bea's whole organisation and how deep each person sits. I only found the direct reports.",
    task: "`dx_org(id, name, mgr_id)`. Return `name` and `depth` for **Bea and everyone below Bea**, with Bea at depth 1, ordered by `depth`, then `name`. PostgreSQL uses a recursive CTE; in Oracle mode try `CONNECT BY`.",
    setup:
      "CREATE TABLE dx_org (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL, mgr_id INTEGER);\nINSERT INTO dx_org VALUES (1,'Ada',NULL),(2,'Bea',1),(3,'Cal',1),(4,'Dot',2),(5,'Eli',2),(6,'Fox',4);",
    hidden: "INSERT INTO dx_org VALUES (7,'Gil',6),(8,'Hana',3),(9,'Abe',2);",
    solution: {
      postgres:
        "WITH RECURSIVE team (id, name, depth) AS (\n  SELECT id, name, 1 FROM dx_org WHERE name = 'Bea'\n  UNION ALL\n  SELECT o.id, o.name, t.depth + 1 FROM dx_org o JOIN team t ON o.mgr_id = t.id\n)\nSELECT name, depth FROM team ORDER BY depth, name",
      oracle:
        "SELECT name, LEVEL AS depth\nFROM dx_org\nSTART WITH name = 'Bea'\nCONNECT BY PRIOR id = mgr_id\nORDER BY depth, name",
    },
    ordered: true,
    hints: [
      "A single self-join reaches one level. The tree can be any depth.",
      "Start at Bea, then repeatedly add people whose `mgr_id` is someone already found, counting the level as you go.",
      "Oracle: `START WITH name = 'Bea' CONNECT BY PRIOR id = mgr_id`, selecting `LEVEL`. PostgreSQL: `WITH RECURSIVE` with `depth + 1` in the recursive part.",
    ],
    codex: ["connect-by", "recursive-cte"],
    tables: ["dx_org"],
  },
  {
    id: "dx-row-generator",
    title: "The Silent Days",
    taunt: "The weekly chart needs seven days. Mine has four, because nothing sold on the others.",
    task: "`dx_orders(id, day_no, amount)` covers days 1 to 7. Return **all seven days** as `day_no` with `total` (0 when nothing sold), ordered by `day_no`. PostgreSQL has `generate_series`; in Oracle mode generate the days from `DUAL` with `CONNECT BY LEVEL`.",
    setup:
      "CREATE TABLE dx_orders (id INTEGER PRIMARY KEY, day_no INTEGER NOT NULL, amount INTEGER NOT NULL);\nINSERT INTO dx_orders VALUES (1,1,10),(2,1,5),(3,3,20),(4,4,8),(5,6,12);",
    hidden: "INSERT INTO dx_orders VALUES (6,7,30),(7,3,1);",
    solution: {
      postgres:
        "SELECT d.day_no, COALESCE(SUM(o.amount), 0) AS total\nFROM generate_series(1, 7) AS d(day_no)\nLEFT JOIN dx_orders o ON o.day_no = d.day_no\nGROUP BY d.day_no\nORDER BY d.day_no",
      oracle:
        "SELECT d.day_no, NVL(SUM(o.amount), 0) AS total\nFROM (SELECT LEVEL AS day_no FROM dual CONNECT BY LEVEL <= 7) d\nLEFT JOIN dx_orders o ON o.day_no = d.day_no\nGROUP BY d.day_no\nORDER BY d.day_no",
    },
    ordered: true,
    hints: [
      "`GROUP BY` cannot invent a group for a day with no rows. The list of days has to come from somewhere else.",
      "Generate the numbers 1 to 7, `LEFT JOIN` the orders to them, and turn the `NULL` sum into 0.",
      "PostgreSQL: `generate_series(1, 7) AS d(day_no)`. Oracle: `(SELECT LEVEL AS day_no FROM dual CONNECT BY LEVEL <= 7) d`.",
    ],
    codex: ["row-generators", "dual"],
    tables: ["dx_orders"],
  },
];

/** Plausible wrong attempts in each dialect where the trap differs. Each runs and is graded wrong. */
export const DIALECT_NAIVE: Record<string, { postgres: string; oracle: string }> = (() => {
  const both = (sql: string) => ({ postgres: sql, oracle: sql });
  return {
    "dx-decode-null": both("SELECT id, CASE region WHEN NULL THEN 'Unknown' WHEN 'N' THEN 'North' WHEN 'S' THEN 'South' ELSE 'Other' END AS label FROM dx_leads ORDER BY id"),
    "dx-rownum": {
      postgres: "SELECT id, amount FROM dx_invoices ORDER BY amount, id LIMIT 3",
      oracle: "SELECT id, amount FROM dx_invoices WHERE ROWNUM <= 3 ORDER BY amount DESC, id",
    },
    "dx-add-months": both("SELECT id, start_date + 180 AS end_date FROM dx_contracts ORDER BY id"),
    "dx-connect-by": both("SELECT name, CASE WHEN name = 'Bea' THEN 1 ELSE 2 END AS depth FROM dx_org WHERE name = 'Bea' OR mgr_id = (SELECT id FROM dx_org WHERE name = 'Bea') ORDER BY depth, name"),
    "dx-row-generator": both("SELECT day_no, SUM(amount) AS total FROM dx_orders GROUP BY day_no ORDER BY day_no"),
  };
})();
