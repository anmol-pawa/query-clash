import type { Mission } from "../types";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * "Fix the query" missions (K1). Each one opens with a buggy query in the editor (`starter`) that runs but
 * returns the wrong rows (or none). The task states what the right answer shows; hidden data adds the rows that
 * punish a patch that only fits the visible data. Not yet wired into a mode: K1b adds the route.
 * The buggy starter is also the "naive" attempt: tests assert it fails against the reference.
 */
export const FIX_MISSIONS: Mission[] = [
  {
    id: "fix-left-join",
    title: "The Vanishing Customers",
    taunt: "Your report counts orders per customer. Funny, the customers with none are not in it. No orders, no existence?",
    task: "The query in the editor should list **every** customer with how many orders they placed, including customers with **zero** orders (shown as `0`), sorted by name. Today the customers without orders are missing. Fix it.",
    setup:
      "CREATE TABLE fx_customers (id INTEGER PRIMARY KEY, name VARCHAR(20) NOT NULL);\nCREATE TABLE fx_orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL);\nINSERT INTO fx_customers VALUES (1,'Ana'),(2,'Bo'),(3,'Cy'),(4,'Di');\nINSERT INTO fx_orders VALUES (1,1),(2,1),(3,2),(4,2),(5,2);",
    hidden: "INSERT INTO fx_customers VALUES (5,'Ed'),(6,'Flo');\nINSERT INTO fx_orders VALUES (6,3),(7,6);",
    starter: same(
      "SELECT c.name, COUNT(o.id) AS orders\nFROM fx_customers c\nJOIN fx_orders o ON o.customer_id = c.id\nGROUP BY c.name\nORDER BY c.name",
    ),
    solution: same(
      "SELECT c.name, COUNT(o.id) AS orders\nFROM fx_customers c\nLEFT JOIN fx_orders o ON o.customer_id = c.id\nGROUP BY c.name\nORDER BY c.name",
    ),
    ordered: true,
    hints: [
      "An inner join keeps only rows that match on both sides. Which customers can never match an order?",
      "To keep every row of the left table, use a `LEFT JOIN`. The unmatched customers then get NULL in the order columns.",
      "Change `JOIN` to `LEFT JOIN`, and keep `COUNT(o.id)` (not `COUNT(*)`): counting a column skips the NULLs, so a customer with no orders gets 0 instead of 1.",
    ],
    codex: ["outer-join", "inner-join"],
    tables: ["fx_customers", "fx_orders"],
  },
  {
    id: "fix-fanout",
    title: "Money Counted Twice",
    taunt: "Ana's two-item order was billed twice in my report. Join two many-sided tables and every row multiplies. Try to explain that to finance.",
    task: "Per customer, the report should show `revenue` (the sum of their `fx_orders.total`, each order counted **once**) and `units` (the sum of `fx_items.qty`; an order with no items adds 0 units but still counts its revenue). Only customers who have orders, sorted by name. Today `revenue` is too high. Fix it.",
    setup:
      "CREATE TABLE fx_customers (id INTEGER PRIMARY KEY, name VARCHAR(20) NOT NULL);\nCREATE TABLE fx_orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, total INTEGER NOT NULL);\nCREATE TABLE fx_items (order_id INTEGER NOT NULL, sku VARCHAR(5) NOT NULL, qty INTEGER NOT NULL);\nINSERT INTO fx_customers VALUES (1,'Ana'),(2,'Bo'),(3,'Cy');\nINSERT INTO fx_orders VALUES (1,1,100),(2,1,50),(3,2,80),(4,2,20);\nINSERT INTO fx_items VALUES (1,'a',2),(1,'b',1),(2,'a',1),(3,'a',3),(3,'b',1),(3,'c',1);",
    hidden: "INSERT INTO fx_orders VALUES (5,1,30),(6,3,60);\nINSERT INTO fx_items VALUES (5,'a',1),(5,'b',1),(5,'c',1),(5,'d',4),(6,'a',2);",
    starter: same(
      "SELECT c.name, SUM(o.total) AS revenue, SUM(i.qty) AS units\nFROM fx_customers c\nJOIN fx_orders o ON o.customer_id = c.id\nLEFT JOIN fx_items i ON i.order_id = o.id\nGROUP BY c.name\nORDER BY c.name",
    ),
    solution: same(
      "SELECT c.name, SUM(o.total) AS revenue, SUM(COALESCE(u.units, 0)) AS units\nFROM fx_customers c\nJOIN fx_orders o ON o.customer_id = c.id\nLEFT JOIN (SELECT order_id, SUM(qty) AS units FROM fx_items GROUP BY order_id) u ON u.order_id = o.id\nGROUP BY c.name\nORDER BY c.name",
    ),
    ordered: true,
    hints: [
      "Count the rows after the joins: an order with 3 items becomes 3 rows, and `SUM(o.total)` adds its total 3 times.",
      "Aggregate the many-side **before** joining: collapse `fx_items` to one row per order, then join that to `orders`.",
      "Join a subquery `SELECT order_id, SUM(qty) AS units FROM fx_items GROUP BY order_id` with `LEFT JOIN` (orders without items must survive) and sum `COALESCE(u.units, 0)`. `SUM(DISTINCT o.total)` is not a fix: two orders with the same total would collapse into one.",
    ],
    codex: ["group-by", "aggregates"],
    tables: ["fx_customers", "fx_orders", "fx_items"],
  },
  {
    id: "fix-where-having",
    title: "The Late Filter",
    taunt: "Departments with two or more active people, you said. I count everyone, active or not, and nobody notices until payroll.",
    task: "List the departments that have **at least 2 active employees** (`status = 'active'`), with that active head-count as `active_n`, sorted by `dept`. Today the count includes inactive employees, so departments show up that should not, and the numbers are too big. Fix it.",
    setup:
      "CREATE TABLE fx_staff (id INTEGER PRIMARY KEY, dept VARCHAR(10) NOT NULL, status VARCHAR(10) NOT NULL);\nINSERT INTO fx_staff VALUES (1,'eng','active'),(2,'eng','active'),(3,'eng','active'),(4,'eng','left'),(5,'ops','active'),(6,'ops','left'),(7,'ops','left'),(8,'hr','active'),(9,'hr','active'),(10,'qa','active'),(11,'qa','left');",
    hidden: "INSERT INTO fx_staff VALUES (12,'qa','active'),(13,'legal','left'),(14,'legal','left'),(15,'legal','left'),(16,'ops','active');",
    starter: same(
      "SELECT dept, COUNT(*) AS active_n\nFROM fx_staff\nGROUP BY dept\nHAVING COUNT(*) >= 2\nORDER BY dept",
    ),
    solution: same(
      "SELECT dept, COUNT(*) AS active_n\nFROM fx_staff\nWHERE status = 'active'\nGROUP BY dept\nHAVING COUNT(*) >= 2\nORDER BY dept",
    ),
    ordered: true,
    hints: [
      "`GROUP BY` collapses rows first, `HAVING` then filters whole groups. At the moment of `COUNT(*)`, which rows are in the group?",
      "A condition on single rows (`status`) belongs in `WHERE`, which runs before grouping. A condition on an aggregate (`COUNT(*) >= 2`) belongs in `HAVING`.",
      "Add `WHERE status = 'active'` before `GROUP BY`, keep the `HAVING`. Putting `status = 'active'` in `HAVING` instead would be rejected: `status` is neither grouped nor aggregated there.",
    ],
    codex: ["having", "group-by"],
    tables: ["fx_staff"],
  },
  {
    id: "fix-null-compare",
    title: "Unknown Is Not Allowed",
    taunt: "Everyone who is not banned may enter, you said. Those whose status nobody filled in? Comparing nothing to something gives me nothing.",
    task: "List the ids of every user who is **not banned**, including users whose `status` is still unknown (NULL), sorted by id. A user is banned when `status = 'banned'`. Today the users with no status are missing. Fix it.",
    setup:
      "CREATE TABLE users_t (id INTEGER PRIMARY KEY, status VARCHAR(10));\nINSERT INTO users_t VALUES (1,'ok'),(2,'banned'),(3,NULL),(4,'ok'),(5,'banned'),(6,NULL);",
    hidden: "INSERT INTO users_t VALUES (7,NULL),(8,'trial'),(9,'banned');",
    starter: same("SELECT id\nFROM users_t\nWHERE status <> 'banned'\nORDER BY id"),
    solution: same("SELECT id\nFROM users_t\nWHERE status IS NULL OR status <> 'banned'\nORDER BY id"),
    ordered: true,
    hints: [
      "What does `NULL <> 'banned'` evaluate to? Not true, not false.",
      "`WHERE` keeps a row only when the condition is TRUE. UNKNOWN (what any comparison with NULL gives) is dropped. You have to ask about NULL explicitly.",
      "`WHERE status IS NULL OR status <> 'banned'`. PostgreSQL also has `status IS DISTINCT FROM 'banned'`, which Oracle lacks; the `IS NULL OR` form works in both.",
    ],
    codex: ["null", "predicates"],
    tables: ["users_t"],
  },
  {
    id: "fix-date-range",
    title: "The Missing Last Day",
    taunt: "March, you said: BETWEEN the first and the thirty-first. The thirty-first at 9:15? That is after midnight, so it does not count.",
    task: "List the ids of the orders placed **in March 2026** (from March 1st 00:00 up to, but not including, April 1st 00:00), sorted by id. `placed_at` is a timestamp with a time of day. Today the orders from the last day of March are missing. Fix it.",
    setup:
      "CREATE TABLE shop_orders (id INTEGER PRIMARY KEY, placed_at TIMESTAMP NOT NULL);\nINSERT INTO shop_orders VALUES (1,TIMESTAMP '2026-02-28 23:59:59'),(2,TIMESTAMP '2026-03-01 00:00:00'),(3,TIMESTAMP '2026-03-15 12:30:00'),(4,TIMESTAMP '2026-03-31 09:15:00'),(5,TIMESTAMP '2026-03-31 18:45:00'),(6,TIMESTAMP '2026-04-01 00:00:00');",
    hidden: "INSERT INTO shop_orders VALUES (7,TIMESTAMP '2026-03-31 23:59:59'),(8,TIMESTAMP '2026-03-31 00:00:00'),(9,TIMESTAMP '2026-04-01 00:00:01'),(10,TIMESTAMP '2025-03-20 10:00:00');",
    starter: same(
      "SELECT id\nFROM shop_orders\nWHERE placed_at BETWEEN TIMESTAMP '2026-03-01 00:00:00' AND TIMESTAMP '2026-03-31 00:00:00'\nORDER BY id",
    ),
    solution: same(
      "SELECT id\nFROM shop_orders\nWHERE placed_at >= TIMESTAMP '2026-03-01 00:00:00'\n  AND placed_at < TIMESTAMP '2026-04-01 00:00:00'\nORDER BY id",
    ),
    ordered: true,
    hints: [
      "`BETWEEN` includes both ends. What is the exact instant `'2026-03-31 00:00:00'`, and where does an order at 09:15 that day fall?",
      "With timestamps, use a half-open range: the first instant of the period is included (`>=`), the first instant of the next period is excluded (`<`). It also never needs the 'last second' trick.",
      "`placed_at >= TIMESTAMP '2026-03-01 00:00:00' AND placed_at < TIMESTAMP '2026-04-01 00:00:00'`. Setting the upper bound to `23:59:59` still loses fractional seconds.",
    ],
    codex: ["date-literals", "predicates"],
    tables: ["shop_orders"],
  },
  {
    id: "fix-group-col",
    title: "The Silenced Error",
    taunt: "The database complained that `level` was not in the GROUP BY, so someone wrapped it in MIN(). The error is gone. So is every level but one.",
    task: "Report the total pay per **department and level** (`total_pay`), one row per (`dept`, `level`) pair, sorted by `dept`, then `level`. Today each department shows a single row with only its lowest level. Fix it.",
    setup:
      "CREATE TABLE fx_pay (id INTEGER PRIMARY KEY, dept VARCHAR(10) NOT NULL, level VARCHAR(10) NOT NULL, salary INTEGER NOT NULL);\nINSERT INTO fx_pay VALUES (1,'eng','junior',60),(2,'eng','junior',70),(3,'eng','senior',120),(4,'ops','junior',50),(5,'ops','senior',90),(6,'ops','senior',100);",
    hidden: "INSERT INTO fx_pay VALUES (7,'eng','staff',200),(8,'hr','junior',40),(9,'hr','senior',75),(10,'ops','staff',150);",
    starter: same(
      "SELECT dept, MIN(level) AS level, SUM(salary) AS total_pay\nFROM fx_pay\nGROUP BY dept\nORDER BY dept, level",
    ),
    solution: same(
      "SELECT dept, level, SUM(salary) AS total_pay\nFROM fx_pay\nGROUP BY dept, level\nORDER BY dept, level",
    ),
    ordered: true,
    hints: [
      "Count the groups in the result. How many distinct (`dept`, `level`) pairs does the data have, and how many rows come back?",
      "Every non-aggregated column in the `SELECT` list must be a grouping column. Wrapping it in `MIN()` makes the error go away but hides the other levels; the grouping itself is what is wrong.",
      "`SELECT dept, level, SUM(salary) ... GROUP BY dept, level`. The group is defined by the whole list, so one row appears per pair.",
    ],
    codex: ["group-by", "aggregates"],
    tables: ["fx_pay"],
  },
  {
    id: "fix-count-distinct",
    title: "Visits Are Not Visitors",
    taunt: "Daily active users, you said. I count every page view. One very keen user is now a crowd.",
    task: "For each `day`, report `visitors`: the number of **different** users who visited that day (one user visiting five times counts once). Sorted by `day`. Today the number is the count of visits. Fix it.",
    setup:
      "CREATE TABLE fx_visits (id INTEGER PRIMARY KEY, day VARCHAR(10) NOT NULL, user_id INTEGER NOT NULL);\nINSERT INTO fx_visits VALUES (1,'2026-05-01',1),(2,'2026-05-01',1),(3,'2026-05-01',2),(4,'2026-05-02',3),(5,'2026-05-02',3),(6,'2026-05-02',3),(7,'2026-05-02',1);",
    hidden: "INSERT INTO fx_visits VALUES (8,'2026-05-01',2),(9,'2026-05-01',2),(10,'2026-05-03',4),(11,'2026-05-03',4),(12,'2026-05-03',5);",
    starter: same("SELECT day, COUNT(user_id) AS visitors\nFROM fx_visits\nGROUP BY day\nORDER BY day"),
    solution: same("SELECT day, COUNT(DISTINCT user_id) AS visitors\nFROM fx_visits\nGROUP BY day\nORDER BY day"),
    ordered: true,
    hints: [
      "Look at 2026-05-02 in the data: four rows, but how many different people?",
      "`COUNT(col)` counts non-NULL rows. To count different values you need to say so.",
      "`COUNT(DISTINCT user_id)`. Putting `DISTINCT` in front of the whole `SELECT` would not help: it removes duplicate result rows, not duplicate users inside a group.",
    ],
    codex: ["aggregates", "distinct"],
    tables: ["fx_visits"],
  },
  {
    id: "fix-not-in-null",
    title: "The Poisoned List",
    taunt: "People who never referred anyone: easy. Except the list returns nobody. One blank in the data and `NOT IN` gives up on everything.",
    task: "List the `name` of every person who has **not referred anyone** (their id never appears as `referrer_id` in `fx_refs`), sorted by name. Some rows in `fx_refs` have no referrer (NULL). Today the query returns nothing at all. Fix it.",
    setup:
      "CREATE TABLE fx_people (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL);\nCREATE TABLE fx_refs (id INTEGER PRIMARY KEY, referrer_id INTEGER, joined_id INTEGER NOT NULL);\nINSERT INTO fx_people VALUES (1,'Ana'),(2,'Bo'),(3,'Cy'),(4,'Di');\nINSERT INTO fx_refs VALUES (1,1,2),(2,NULL,3),(3,2,4);",
    hidden: "INSERT INTO fx_people VALUES (5,'Ed'),(6,'Flo');\nINSERT INTO fx_refs VALUES (4,5,6),(5,NULL,1);",
    starter: same(
      "SELECT name\nFROM fx_people\nWHERE id NOT IN (SELECT referrer_id FROM fx_refs)\nORDER BY name",
    ),
    solution: same(
      "SELECT p.name\nFROM fx_people p\nWHERE NOT EXISTS (SELECT 1 FROM fx_refs r WHERE r.referrer_id = p.id)\nORDER BY p.name",
    ),
    ordered: true,
    hints: [
      "`id NOT IN (1, NULL, 2)` expands to `id <> 1 AND id <> NULL AND id <> 2`. What does the middle term evaluate to?",
      "With a NULL in the list, `NOT IN` can never be TRUE: it is FALSE or UNKNOWN for every row. The anti-join has to be written another way.",
      "`WHERE NOT EXISTS (SELECT 1 FROM fx_refs r WHERE r.referrer_id = p.id)`. Adding `WHERE referrer_id IS NOT NULL` inside the `NOT IN` list also works; `NOT EXISTS` is safe even when you forget.",
    ],
    codex: ["not-in-null", "anti-join"],
    tables: ["fx_people", "fx_refs"],
  },
  {
    id: "fix-int-division",
    title: "The Rounded-Down Rate",
    taunt: "Pass rate per course: 0, 0, 100. Nobody is that consistent. Two integers divided stay integers, and the fraction vanishes.",
    task: "For each `course`, report `pass_pct`: the percentage of attempts with `passed = 1`, rounded to **one decimal place** (for example 3 of 4 is `75`, 1 of 3 is `33.3`). Sorted by `course`. Today the percentage is always 0 or 100. Fix it.",
    setup:
      "CREATE TABLE fx_attempts (id INTEGER PRIMARY KEY, course VARCHAR(10) NOT NULL, passed INTEGER NOT NULL);\nINSERT INTO fx_attempts VALUES (1,'algo',1),(2,'algo',1),(3,'algo',1),(4,'algo',0),(5,'db',1),(6,'db',0),(7,'db',0),(8,'os',1),(9,'os',1);",
    hidden: "INSERT INTO fx_attempts VALUES (10,'db',0),(11,'db',1),(12,'db',0),(13,'net',0),(14,'net',0),(15,'net',1);",
    starter: same(
      "SELECT course, SUM(passed) / COUNT(*) * 100 AS pass_pct\nFROM fx_attempts\nGROUP BY course\nORDER BY course",
    ),
    solution: same(
      "SELECT course, ROUND(100.0 * SUM(passed) / COUNT(*), 1) AS pass_pct\nFROM fx_attempts\nGROUP BY course\nORDER BY course",
    ),
    ordered: true,
    hints: [
      "In PostgreSQL `3 / 4` is `0`: when both sides are integers the result is an integer. What does `SUM(passed) / COUNT(*)` give for 3 of 4?",
      "Make one side non-integer **before** dividing, and multiply by 100 before the division too. Dividing first and multiplying after the truncation cannot bring the fraction back.",
      "`ROUND(100.0 * SUM(passed) / COUNT(*), 1)`. `100 * SUM(passed) / COUNT(*)` still truncates (the 1-of-3 course shows 33 instead of 33.3). Oracle does not truncate integer division, so this form makes both engines agree.",
    ],
    codex: ["expressions", "aggregates"],
    tables: ["fx_attempts"],
  },
  {
    id: "fix-left-filter",
    title: "The Filter That Ate the Join",
    taunt: "I used a LEFT JOIN so nobody gets dropped. Then I filtered the right side in WHERE. Now nobody without a paid invoice exists again.",
    task: "For **every** client, report how many **paid** invoices they have (`paid_n`, `0` when none), sorted by `name`. Today clients without a paid invoice are missing even though the query uses a `LEFT JOIN`. Fix it.",
    setup:
      "CREATE TABLE fx_clients (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL);\nCREATE TABLE fx_invoices (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, status VARCHAR(10) NOT NULL);\nINSERT INTO fx_clients VALUES (1,'Ana'),(2,'Bo'),(3,'Cy'),(4,'Di');\nINSERT INTO fx_invoices VALUES (1,1,'paid'),(2,1,'paid'),(3,1,'open'),(4,2,'open'),(5,3,'paid');",
    hidden: "INSERT INTO fx_clients VALUES (5,'Ed');\nINSERT INTO fx_invoices VALUES (6,2,'void'),(7,5,'open'),(8,5,'open'),(9,3,'paid');",
    starter: same(
      "SELECT c.name, COUNT(i.id) AS paid_n\nFROM fx_clients c\nLEFT JOIN fx_invoices i ON i.client_id = c.id\nWHERE i.status = 'paid'\nGROUP BY c.name\nORDER BY c.name",
    ),
    solution: same(
      "SELECT c.name, COUNT(i.id) AS paid_n\nFROM fx_clients c\nLEFT JOIN fx_invoices i ON i.client_id = c.id AND i.status = 'paid'\nGROUP BY c.name\nORDER BY c.name",
    ),
    ordered: true,
    hints: [
      "After the `LEFT JOIN`, a client with no invoices has NULL in `i.status`. What does `WHERE i.status = 'paid'` do to that row?",
      "A `WHERE` condition on the right table of a `LEFT JOIN` removes the NULL-extended rows, so the join behaves like an inner join. A condition that should only decide which rows **match** belongs in `ON`.",
      "Move it: `LEFT JOIN fx_invoices i ON i.client_id = c.id AND i.status = 'paid'`. Clients whose invoices are all unpaid then get a NULL row and `COUNT(i.id)` is 0.",
    ],
    codex: ["outer-join", "predicates"],
    tables: ["fx_clients", "fx_invoices"],
  },
];
