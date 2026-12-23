import type { Mission } from "../types";

/**
 * K3 Oracle track: dialect pairs. Batch a: DECODE and NULL, ROWNUM, ADD_MONTHS, CONNECT BY, row generators.
 * Batch b: PIVOT, MERGE, NVL/NVL2, FETCH FIRST WITH TIES, date arithmetic. UNPIVOT is not emulated, so no mission needs it.
 * Batch c: ROW_NUMBER vs DISTINCT ON, LISTAGG, MINUS, SYS_CONNECT_BY_PATH, the (+) outer join.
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
  {
    id: "dx-pivot",
    title: "Quarters Across",
    taunt: "One line per rep, I said. I got one line per sale, each mostly empty.",
    task: "`dx_sales(id, rep, quarter, amount)`. Return **one row per rep** with `rep`, `q1` and `q2` (total amount for quarters `'Q1'` and `'Q2'`), ordered by `rep`. A quarter with no sales stays `NULL`. In Oracle mode try `PIVOT`.",
    setup:
      "CREATE TABLE dx_sales (id INTEGER PRIMARY KEY, rep VARCHAR(10) NOT NULL, quarter VARCHAR(2) NOT NULL, amount INTEGER NOT NULL);\nINSERT INTO dx_sales VALUES (1,'Ana','Q1',10),(2,'Ana','Q1',15),(3,'Ana','Q2',20),(4,'Ben','Q2',5);",
    hidden: "INSERT INTO dx_sales VALUES (5,'Cy','Q1',7),(6,'Cy','Q3',99),(7,'Ben','Q2',8),(8,'Dee','Q3',4);",
    solution: {
      postgres:
        "SELECT rep,\n       SUM(amount) FILTER (WHERE quarter = 'Q1') AS q1,\n       SUM(amount) FILTER (WHERE quarter = 'Q2') AS q2\nFROM dx_sales\nGROUP BY rep\nORDER BY rep",
      oracle:
        "SELECT *\nFROM (SELECT rep, quarter, amount FROM dx_sales)\nPIVOT (SUM(amount) FOR quarter IN ('Q1' AS q1, 'Q2' AS q2))\nORDER BY rep",
    },
    ordered: true,
    hints: [
      "Which columns decide what one output row is?",
      "PostgreSQL: group by `rep` only and filter each sum. Oracle: `PIVOT` groups by every source column it does not aggregate or pivot on, so keep `id` out of the source.",
      "Oracle: `FROM (SELECT rep, quarter, amount FROM dx_sales) PIVOT (SUM(amount) FOR quarter IN ('Q1' AS q1, 'Q2' AS q2))`. PostgreSQL: `SUM(amount) FILTER (WHERE quarter = 'Q1')`.",
    ],
    codex: ["pivot"],
    tables: ["dx_sales"],
  },
  {
    id: "dx-merge",
    title: "Restock the Shelves",
    taunt: "The delivery arrived. I wrote it over the old counts and half the warehouse vanished.",
    task: "`dx_stock(sku, qty)` is the shelf; `dx_delivery(line_id, sku, qty)` is today's delivery and can list a `sku` **more than once**. **Add** the delivered quantities to `dx_stock` and insert any new `sku`. The table's final contents are graded. PostgreSQL has `ON CONFLICT` (and `MERGE`); in Oracle mode use `MERGE`.",
    setup:
      "CREATE TABLE dx_stock (sku VARCHAR(6) PRIMARY KEY, qty INTEGER NOT NULL);\nCREATE TABLE dx_delivery (line_id INTEGER PRIMARY KEY, sku VARCHAR(6) NOT NULL, qty INTEGER NOT NULL);\nINSERT INTO dx_stock VALUES ('AXE',5),('BOW',2),('CAP',9);\nINSERT INTO dx_delivery VALUES (1,'AXE',3),(2,'AXE',4),(3,'DIM',6);",
    hidden: "INSERT INTO dx_delivery VALUES (4,'BOW',1),(5,'EEL',2),(6,'EEL',2);",
    check: "SELECT sku, qty FROM dx_stock ORDER BY sku",
    solution: {
      postgres:
        "INSERT INTO dx_stock (sku, qty)\nSELECT sku, SUM(qty) FROM dx_delivery GROUP BY sku\nON CONFLICT (sku)\nDO UPDATE SET qty = dx_stock.qty + EXCLUDED.qty",
      oracle:
        "MERGE INTO dx_stock s\nUSING (SELECT sku, SUM(qty) AS qty FROM dx_delivery GROUP BY sku) d\nON (s.sku = d.sku)\nWHEN MATCHED THEN UPDATE SET s.qty = s.qty + d.qty\nWHEN NOT MATCHED THEN INSERT (sku, qty) VALUES (d.sku, d.qty)",
    },
    ordered: true,
    hints: [
      "Two delivery lines for one `sku` must not both try to change the same shelf row.",
      "Aggregate the delivery to one row per `sku` first, then update the matches by adding and insert the rest.",
      "Oracle: `MERGE INTO dx_stock s USING (SELECT sku, SUM(qty) AS qty … GROUP BY sku) d ON (s.sku = d.sku)`. PostgreSQL: `ON CONFLICT (sku) DO UPDATE SET qty = dx_stock.qty + EXCLUDED.qty`.",
    ],
    codex: ["merge"],
    tables: ["dx_stock", "dx_delivery"],
  },
  {
    id: "dx-nvl2",
    title: "The Vanishing Payroll",
    taunt: "Total pay is salary plus bonus. Half my staff now earn nothing at all.",
    task: "`dx_staff(id, salary, bonus)`; `bonus` may be `NULL` or `0`. Return `id`, `total` (salary plus bonus, a missing bonus counting as 0) and `plan`: `'bonus'` when a bonus value is recorded (even 0), otherwise `'none'`. Order by `id`. In Oracle mode try `NVL` and `NVL2`.",
    setup:
      "CREATE TABLE dx_staff (id INTEGER PRIMARY KEY, salary INTEGER NOT NULL, bonus INTEGER);\nINSERT INTO dx_staff VALUES (1,100,10),(2,200,NULL),(3,150,0);",
    hidden: "INSERT INTO dx_staff VALUES (4,120,NULL),(5,90,5),(6,80,0);",
    solution: {
      postgres:
        "SELECT id,\n       salary + COALESCE(bonus, 0) AS total,\n       CASE WHEN bonus IS NOT NULL THEN 'bonus' ELSE 'none' END AS plan\nFROM dx_staff\nORDER BY id",
      oracle: "SELECT id,\n       salary + NVL(bonus, 0) AS total,\n       NVL2(bonus, 'bonus', 'none') AS plan\nFROM dx_staff\nORDER BY id",
    },
    ordered: true,
    hints: [
      "Anything plus `NULL` is `NULL`.",
      "Replace a `NULL` bonus before adding. For `plan`, test for `NULL`, not for a positive number.",
      "Oracle: `NVL(bonus, 0)` and `NVL2(bonus, if_not_null, if_null)`. PostgreSQL: `COALESCE(bonus, 0)` and `CASE WHEN bonus IS NOT NULL …`.",
    ],
    codex: ["null-functions", "case"],
    tables: ["dx_staff"],
  },
  {
    id: "dx-with-ties",
    title: "Room on the Podium",
    taunt: "Top three get a medal. Two players tied for third and I flipped a coin. They noticed.",
    task: "`dx_scores(player, score)`. Return `player` and `score` for the **top three places, keeping everyone tied with the third row** (any row order). PostgreSQL has `FETCH FIRST … WITH TIES`; in Oracle mode try an analytic `RANK()` (Oracle 12c+ also accepts `WITH TIES`).",
    setup:
      "CREATE TABLE dx_scores (player VARCHAR(10) PRIMARY KEY, score INTEGER NOT NULL);\nINSERT INTO dx_scores VALUES ('Ivy',90),('Jon',80),('Kit',70),('Lou',70),('Max',60);",
    hidden: "INSERT INTO dx_scores VALUES ('Nia',90),('Oz',80);",
    solution: {
      postgres: "SELECT player, score\nFROM dx_scores\nORDER BY score DESC\nFETCH FIRST 3 ROWS WITH TIES",
      oracle:
        "SELECT player, score\nFROM (\n  SELECT player, score, RANK() OVER (ORDER BY score DESC) AS place\n  FROM dx_scores\n)\nWHERE place <= 3",
    },
    hints: [
      "A hard cut at three rows picks one of the tied players arbitrarily.",
      "Keep every row whose `RANK()` by score is at most 3. `DENSE_RANK` would let in too many after a tie higher up.",
      "PostgreSQL (13+): `ORDER BY score DESC FETCH FIRST 3 ROWS WITH TIES`, ordering by `score` alone. Oracle: `RANK() OVER (ORDER BY score DESC)` in a subquery, then `WHERE place <= 3`.",
    ],
    codex: ["top-n"],
    tables: ["dx_scores"],
  },
  {
    id: "dx-date-math",
    title: "Days Across the Line",
    taunt: "Invoiced on the 28th, paid on the 3rd. My report says it took minus twenty-five days.",
    task: "`dx_bills(id, billed_on, paid_on)`; `paid_on` is `NULL` while unpaid. Return `id`, `bill_month` (first day of the month of `billed_on`) and `days_to_pay` (calendar days between the two dates, `NULL` if unpaid), ordered by `id`.",
    setup:
      "CREATE TABLE dx_bills (id INTEGER PRIMARY KEY, billed_on DATE NOT NULL, paid_on DATE);\nINSERT INTO dx_bills VALUES (1,DATE '2026-01-05',DATE '2026-01-20'),(2,DATE '2026-01-28',DATE '2026-02-03'),(3,DATE '2026-03-15',NULL);",
    hidden: "INSERT INTO dx_bills VALUES (4,DATE '2026-12-30',DATE '2027-01-02'),(5,DATE '2028-02-28',DATE '2028-03-01'),(6,DATE '2026-06-01',DATE '2026-08-01');",
    solution: {
      postgres:
        "SELECT id,\n       CAST(DATE_TRUNC('month', billed_on) AS DATE) AS bill_month,\n       paid_on - billed_on AS days_to_pay\nFROM dx_bills\nORDER BY id",
      oracle: "SELECT id,\n       TRUNC(billed_on, 'MM') AS bill_month,\n       paid_on - billed_on AS days_to_pay\nFROM dx_bills\nORDER BY id",
    },
    ordered: true,
    hints: [
      "Day-of-month numbers forget which month they came from.",
      "Subtract one date from the other to get days. Truncate to the month for `bill_month`.",
      "`paid_on - billed_on` in both. Month start: `TRUNC(billed_on, 'MM')` in Oracle, `DATE_TRUNC('month', billed_on)` cast to `DATE` in PostgreSQL. Real Oracle `DATE`s can carry a time, which would give fractional days.",
    ],
    codex: ["date-literals"],
    tables: ["dx_bills"],
  },
  {
    id: "dx-latest-reading",
    title: "The Latest Word",
    taunt: "I wanted each sensor's newest reading. I got the newest date and somebody else's highest value.",
    task: "`dx_readings(id, sensor, read_on, value)`. Return `sensor`, `read_on` and `value` from **each sensor's newest row** (no sensor has two readings on one day), ordered by `sensor`. PostgreSQL has `DISTINCT ON`; in Oracle mode use the analytic `ROW_NUMBER()`.",
    setup:
      "CREATE TABLE dx_readings (id INTEGER PRIMARY KEY, sensor VARCHAR(5) NOT NULL, read_on DATE NOT NULL, value INTEGER NOT NULL);\nINSERT INTO dx_readings VALUES (1,'A',DATE '2026-05-01',90),(2,'A',DATE '2026-05-03',40),(3,'B',DATE '2026-05-02',55),(4,'B',DATE '2026-05-01',70);",
    hidden: "INSERT INTO dx_readings VALUES (5,'C',DATE '2026-04-30',12),(6,'A',DATE '2026-05-02',99),(7,'B',DATE '2026-05-04',5);",
    solution: {
      postgres: "SELECT DISTINCT ON (sensor) sensor, read_on, value\nFROM dx_readings\nORDER BY sensor, read_on DESC",
      oracle:
        "SELECT sensor, read_on, value\nFROM (\n  SELECT sensor, read_on, value,\n         ROW_NUMBER() OVER (PARTITION BY sensor ORDER BY read_on DESC) AS rn\n  FROM dx_readings\n)\nWHERE rn = 1\nORDER BY sensor",
    },
    ordered: true,
    hints: [
      "`MAX(read_on)` and `MAX(value)` can come from two different rows.",
      "Rank the rows within each sensor by date, newest first, and keep the whole first row.",
      "PostgreSQL: `SELECT DISTINCT ON (sensor) … ORDER BY sensor, read_on DESC`. Oracle: `ROW_NUMBER() OVER (PARTITION BY sensor ORDER BY read_on DESC)` in a subquery, then `rn = 1`.",
    ],
    codex: ["top-n-per-group", "window-functions"],
    tables: ["dx_readings"],
  },
  {
    id: "dx-listagg",
    title: "Roll Call, One Line",
    taunt: "I asked for each crew on one line, alphabetically. I got them in the order they were hired.",
    task: "`dx_crew(id, team, name)`. Return `team` and `members`: the team's names joined with `,` (no spaces) in **alphabetical order**, one row per team, ordered by `team`. PostgreSQL has `STRING_AGG`; in Oracle mode use `LISTAGG`.",
    setup:
      "CREATE TABLE dx_crew (id INTEGER PRIMARY KEY, team VARCHAR(5) NOT NULL, name VARCHAR(10) NOT NULL);\nINSERT INTO dx_crew VALUES (1,'red','Zed'),(2,'red','Amy'),(3,'blue','Noa'),(4,'blue','Ben');",
    hidden: "INSERT INTO dx_crew VALUES (5,'red','Kim'),(6,'gold','Uma');",
    solution: {
      postgres: "SELECT team, STRING_AGG(name, ',' ORDER BY name) AS members\nFROM dx_crew\nGROUP BY team\nORDER BY team",
      oracle: "SELECT team, LISTAGG(name, ',') WITHIN GROUP (ORDER BY name) AS members\nFROM dx_crew\nGROUP BY team\nORDER BY team",
    },
    ordered: true,
    hints: [
      "The order inside the joined string is separate from the order of the output rows.",
      "Give the aggregate its own ordering by name.",
      "PostgreSQL: `STRING_AGG(name, ',' ORDER BY name)`. Oracle: `LISTAGG(name, ',') WITHIN GROUP (ORDER BY name)`.",
    ],
    codex: ["group-by", "aggregates"],
    tables: ["dx_crew"],
  },
  {
    id: "dx-minus",
    title: "The No-Shows",
    taunt: "Who was invited and never came? My query says everyone came. The room was half empty.",
    task: "`dx_invited(email)` may repeat an address; `dx_attended(email)` may contain `NULL` (an unreadable badge). Return each invited `email` that never attended, **once** (any row order). PostgreSQL has `EXCEPT`; in Oracle mode use `MINUS`.",
    setup:
      "CREATE TABLE dx_invited (email VARCHAR(20) NOT NULL);\nCREATE TABLE dx_attended (email VARCHAR(20));\nINSERT INTO dx_invited VALUES ('a@x.io'),('b@x.io'),('b@x.io'),('c@x.io');\nINSERT INTO dx_attended VALUES ('a@x.io'),(NULL);",
    hidden: "INSERT INTO dx_invited VALUES ('d@x.io'),('e@x.io'),('e@x.io');\nINSERT INTO dx_attended VALUES ('d@x.io'),('z@x.io');",
    solution: {
      postgres: "SELECT email FROM dx_invited\nEXCEPT\nSELECT email FROM dx_attended",
      oracle: "SELECT email FROM dx_invited\nMINUS\nSELECT email FROM dx_attended",
    },
    hints: [
      "`x NOT IN (…, NULL)` is never true.",
      "A set difference compares whole rows, removes duplicates and is not tripped up by the `NULL`. `NOT EXISTS` with `DISTINCT` works too.",
      "`SELECT email FROM dx_invited EXCEPT SELECT email FROM dx_attended`; in Oracle the operator is spelled `MINUS` (21c also accepts `EXCEPT`).",
    ],
    codex: ["set-operators", "null-functions"],
    tables: ["dx_invited", "dx_attended"],
  },
  {
    id: "dx-path",
    title: "Breadcrumbs",
    taunt: "Every category needs its full path. Mine only remembers its parent.",
    task: "`dx_cats(id, name, parent_id)`. Return `name` and `path` for **every** category, where `path` starts at the root and puts `/` before each name, e.g. `/Gear/Camp` (any row order). In Oracle mode try `SYS_CONNECT_BY_PATH`.",
    setup:
      "CREATE TABLE dx_cats (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL, parent_id INTEGER);\nINSERT INTO dx_cats VALUES (1,'Gear',NULL),(2,'Camp',1),(3,'Tents',2),(4,'Food',NULL);",
    hidden: "INSERT INTO dx_cats VALUES (5,'Dome',3),(6,'Dried',4),(7,'Lamps',2);",
    solution: {
      postgres:
        "WITH RECURSIVE tree (id, name, path) AS (\n  SELECT id, name, '/' || name FROM dx_cats WHERE parent_id IS NULL\n  UNION ALL\n  SELECT c.id, c.name, t.path || '/' || c.name FROM dx_cats c JOIN tree t ON c.parent_id = t.id\n)\nSELECT name, path FROM tree",
      oracle:
        "SELECT name, SYS_CONNECT_BY_PATH(name, '/') AS path\nFROM dx_cats\nSTART WITH parent_id IS NULL\nCONNECT BY PRIOR id = parent_id",
    },
    hints: [
      "The depth is not fixed, so no fixed number of self-joins is enough.",
      "Start at the roots and extend each path by one child at a time.",
      "Oracle: `SYS_CONNECT_BY_PATH(name, '/')` with `START WITH parent_id IS NULL CONNECT BY PRIOR id = parent_id`. PostgreSQL: `WITH RECURSIVE`, concatenating the path with `||`.",
    ],
    codex: ["connect-by", "recursive-cte"],
    tables: ["dx_cats"],
  },
  {
    id: "dx-plus-join",
    title: "Reading the Plus Sign",
    taunt: "I inherited a query full of (+). I 'tidied' one of them away and two teams disappeared.",
    task: "`dx_teams(id, name)` and `dx_players(id, team_id, active)`. Return `name` and `active_players` (the count of players with `active = 1`) for **every** team, including 0, ordered by `name`. In Oracle mode practise the legacy `(+)` outer join you will meet in old code.",
    setup:
      "CREATE TABLE dx_teams (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL);\nCREATE TABLE dx_players (id INTEGER PRIMARY KEY, team_id INTEGER NOT NULL, active INTEGER NOT NULL);\nINSERT INTO dx_teams VALUES (1,'Ants'),(2,'Bats'),(3,'Cats');\nINSERT INTO dx_players VALUES (1,1,1),(2,1,1),(3,1,0),(4,2,0);",
    hidden: "INSERT INTO dx_teams VALUES (4,'Dogs'),(5,'Eels');\nINSERT INTO dx_players VALUES (5,5,1),(6,3,0);",
    solution: {
      postgres:
        "SELECT t.name, COUNT(p.id) AS active_players\nFROM dx_teams t\nLEFT JOIN dx_players p ON p.team_id = t.id AND p.active = 1\nGROUP BY t.id, t.name\nORDER BY t.name",
      oracle:
        "SELECT t.name, COUNT(p.id) AS active_players\nFROM dx_teams t, dx_players p\nWHERE p.team_id(+) = t.id\n  AND p.active(+) = 1\nGROUP BY t.id, t.name\nORDER BY t.name",
    },
    ordered: true,
    hints: [
      "A filter on the optional table applied after the join throws away the rows the join just preserved.",
      "`(+)` marks the side that may be missing. Every condition on that table needs it; in ANSI form those conditions belong in `ON`.",
      "Oracle: `WHERE p.team_id(+) = t.id AND p.active(+) = 1`. PostgreSQL: `LEFT JOIN dx_players p ON p.team_id = t.id AND p.active = 1`. Count `p.id`, not `*`.",
    ],
    codex: ["outer-join"],
    tables: ["dx_teams", "dx_players"],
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
    "dx-pivot": {
      postgres: "SELECT rep, SUM(amount) FILTER (WHERE quarter = 'Q1') AS q1, SUM(amount) FILTER (WHERE quarter = 'Q2') AS q2 FROM dx_sales GROUP BY rep, id ORDER BY rep",
      oracle: "SELECT rep, q1, q2 FROM dx_sales PIVOT (SUM(amount) FOR quarter IN ('Q1' AS q1, 'Q2' AS q2)) ORDER BY rep",
    },
    "dx-merge": {
      postgres: "INSERT INTO dx_stock (sku, qty) SELECT sku, SUM(qty) FROM dx_delivery GROUP BY sku ON CONFLICT (sku) DO UPDATE SET qty = EXCLUDED.qty",
      oracle: "MERGE INTO dx_stock s USING (SELECT sku, SUM(qty) AS qty FROM dx_delivery GROUP BY sku) d ON (s.sku = d.sku) WHEN MATCHED THEN UPDATE SET s.qty = d.qty WHEN NOT MATCHED THEN INSERT (sku, qty) VALUES (d.sku, d.qty)",
    },
    "dx-nvl2": both("SELECT id, salary + bonus AS total, CASE WHEN bonus > 0 THEN 'bonus' ELSE 'none' END AS plan FROM dx_staff ORDER BY id"),
    "dx-with-ties": both("SELECT player, score FROM dx_scores ORDER BY score DESC, player FETCH FIRST 3 ROWS ONLY"),
    "dx-latest-reading": both("SELECT sensor, MAX(read_on) AS read_on, MAX(value) AS value FROM dx_readings GROUP BY sensor ORDER BY sensor"),
    "dx-listagg": {
      postgres: "SELECT team, STRING_AGG(name, ',' ORDER BY id) AS members FROM dx_crew GROUP BY team ORDER BY team",
      oracle: "SELECT team, LISTAGG(name, ',') WITHIN GROUP (ORDER BY id) AS members FROM dx_crew GROUP BY team ORDER BY team",
    },
    "dx-minus": both("SELECT DISTINCT email FROM dx_invited WHERE email NOT IN (SELECT email FROM dx_attended)"),
    "dx-path": both("SELECT c.name, COALESCE('/' || p.name, '') || '/' || c.name AS path FROM dx_cats c LEFT JOIN dx_cats p ON p.id = c.parent_id"),
    "dx-plus-join": {
      postgres: "SELECT t.name, COUNT(p.id) AS active_players FROM dx_teams t LEFT JOIN dx_players p ON p.team_id = t.id WHERE p.active = 1 GROUP BY t.id, t.name ORDER BY t.name",
      oracle: "SELECT t.name, COUNT(p.id) AS active_players FROM dx_teams t, dx_players p WHERE p.team_id(+) = t.id AND p.active = 1 GROUP BY t.id, t.name ORDER BY t.name",
    },
    "dx-date-math": both("SELECT id, billed_on AS bill_month, EXTRACT(DAY FROM paid_on) - EXTRACT(DAY FROM billed_on) AS days_to_pay FROM dx_bills ORDER BY id"),
  };
})();
