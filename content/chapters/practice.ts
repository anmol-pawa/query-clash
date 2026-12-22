import type { Mission } from "../types";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * K2 mission count push, batches a to d: twenty-four screens real products run (dedupe, running balance, top-N per group,
 * funnel, lapsed customers, rolling window; retention, sessions, overlap, pivot, median, islands; runner-up, anti-join, self-join, latest row, month over month, share of total; mutual pairs, missing bonus, bought-everything, price on the day, merged intervals, peak concurrency). Tables are prefixed `pr_`. Each has hidden data and a naive query
 * in `PRACTICE_NAIVE` that tests assert fails. Played in `/practice`.
 * Oracle forms run through the repo's transpiler on PGlite, not on real Oracle.
 */
export const PRACTICE_MISSIONS: Mission[] = [
  {
    id: "pr-dedupe",
    title: "One Account Per Email",
    taunt: "Sign-ups arrive twice, once as Ann@x.io and once as ann@x.io. Your user table now has two Anns, and so do the invoices.",
    task: "`pr_signups(id, email, signup_day)` holds duplicate sign-ups that differ only in letter case. Keep **one row per email, ignoring case**: the earliest by `signup_day`, ties by lower `id`. Return `id` and the **lower-cased** `email` for the kept rows, ordered by `id`.",
    setup:
      "CREATE TABLE pr_signups (id INTEGER PRIMARY KEY, email VARCHAR(40) NOT NULL, signup_day INTEGER NOT NULL);\nINSERT INTO pr_signups VALUES (1,'Ann@x.io',3),(2,'ann@x.io',1),(3,'bob@x.io',2),(4,'BOB@x.io',2),(5,'cy@x.io',5);",
    hidden: "INSERT INTO pr_signups VALUES (6,'CY@x.io',1),(7,'Di@x.io',4),(8,'di@x.io',4);",
    solution: same(
      "SELECT id, email FROM (\n  SELECT id, LOWER(email) AS email,\n         ROW_NUMBER() OVER (PARTITION BY LOWER(email) ORDER BY signup_day, id) AS rn\n  FROM pr_signups\n) t\nWHERE rn = 1\nORDER BY id",
    ),
    ordered: true,
    hints: [
      "`DISTINCT` and `GROUP BY email` treat `Ann@x.io` and `ann@x.io` as different values. Decide the grouping key first.",
      "Number the rows inside each group of lower-cased emails with `ROW_NUMBER() OVER (PARTITION BY … ORDER BY signup_day, id)` and keep number 1.",
      "Wrap the numbered rows in a subquery and filter `rn = 1`; select `LOWER(email)`, not the raw email. `MIN(id)` per email is not the same as the earliest sign-up.",
    ],
    codex: ["ranking"],
    tables: ["pr_signups"],
  },
  {
    id: "pr-running-balance",
    title: "The Running Balance",
    taunt: "A statement needs the balance after every line, per account. Mine just keeps adding across everybody's money.",
    task: "`pr_ledger(id, acct, amount)` lists deposits (positive) and withdrawals (negative) in `id` order. Return `id`, `acct` and `balance`, the **running total of `amount` within that account** up to and including the row, ordered by `id`.",
    setup:
      "CREATE TABLE pr_ledger (id INTEGER PRIMARY KEY, acct VARCHAR(5) NOT NULL, amount INTEGER NOT NULL);\nINSERT INTO pr_ledger VALUES (1,'A',100),(2,'B',50),(3,'A',-30),(4,'B',20),(5,'A',-50),(6,'B',-70);",
    hidden: "INSERT INTO pr_ledger VALUES (7,'C',15),(8,'A',5),(9,'C',-20);",
    solution: same("SELECT id, acct, SUM(amount) OVER (PARTITION BY acct ORDER BY id) AS balance\nFROM pr_ledger\nORDER BY id"),
    ordered: true,
    hints: [
      "A running total is an aggregate that keeps every row: a window function, not `GROUP BY`.",
      "`SUM(amount) OVER (…)`. One clause says which rows form a group, another says in what order they accumulate.",
      "`SUM(amount) OVER (PARTITION BY acct ORDER BY id)`. Without `PARTITION BY` the total runs across all accounts.",
    ],
    codex: ["running-totals"],
    tables: ["pr_ledger"],
  },
  {
    id: "pr-top2-dept",
    title: "Two Best Paid Per Team",
    taunt: "Show the two best paid people of every department. I'll hand you only the two best paid people of the whole company.",
    task: "`pr_staff(id, name, dept, salary)`. For **each department** return its **two highest salaries** (ties broken by lower `id`): `dept`, `name`, `salary`, ordered by `dept`, then `salary` descending, then `id`. A department with fewer than two people returns what it has.",
    setup:
      "CREATE TABLE pr_staff (id INTEGER PRIMARY KEY, name VARCHAR(20) NOT NULL, dept VARCHAR(10) NOT NULL, salary INTEGER NOT NULL);\nINSERT INTO pr_staff VALUES (1,'Ann','eng',140),(2,'Bo','eng',120),(3,'Cy','eng',130),(4,'Di','ops',90),(5,'Ed','ops',95),(6,'Flo','hr',70);",
    hidden: "INSERT INTO pr_staff VALUES (7,'Gus','hr',70),(8,'Hal','hr',70),(9,'Ivy','ops',95);",
    solution: same(
      "SELECT dept, name, salary FROM (\n  SELECT dept, name, salary, id,\n         ROW_NUMBER() OVER (PARTITION BY dept ORDER BY salary DESC, id) AS rn\n  FROM pr_staff\n) t\nWHERE rn <= 2\nORDER BY dept, salary DESC, id",
    ),
    ordered: true,
    hints: [
      "`LIMIT 2` limits the whole result once. You need 'the first two of each group'.",
      "Rank inside each department with a window function, then keep ranks 1 and 2 in an outer query.",
      "`ROW_NUMBER() OVER (PARTITION BY dept ORDER BY salary DESC, id)` and `WHERE rn <= 2`. `RANK()` would let tied salaries push a third person in.",
    ],
    codex: ["top-n-per-group"],
    tables: ["pr_staff"],
  },
  {
    id: "pr-funnel",
    title: "The Leaky Funnel",
    taunt: "Marketing wants the funnel: viewed, carted, bought. My bought count is bigger than my viewed count. Somebody is lying.",
    task: "`pr_events(user_id, step)` has rows `view`, `cart` and `buy` (a user may repeat a step). Count a user at a step **only if they also did every earlier step**: `viewed` = users with a view, `carted` = users with a view **and** a cart, `bought` = users with a view, a cart **and** a buy. Return one row with columns `viewed`, `carted`, `bought`.",
    setup:
      "CREATE TABLE pr_events (user_id INTEGER NOT NULL, step VARCHAR(5) NOT NULL);\nINSERT INTO pr_events VALUES (1,'view'),(1,'cart'),(1,'buy'),(1,'view'),(2,'view'),(2,'cart'),(3,'view'),(4,'cart'),(4,'buy'),(5,'buy');",
    hidden: "INSERT INTO pr_events VALUES (6,'view'),(6,'buy'),(7,'view'),(7,'cart'),(7,'buy');",
    solution: same(
      "SELECT SUM(v) AS viewed, SUM(v * c) AS carted, SUM(v * c * b) AS bought\nFROM (\n  SELECT user_id,\n         MAX(CASE WHEN step = 'view' THEN 1 ELSE 0 END) AS v,\n         MAX(CASE WHEN step = 'cart' THEN 1 ELSE 0 END) AS c,\n         MAX(CASE WHEN step = 'buy' THEN 1 ELSE 0 END) AS b\n  FROM pr_events\n  GROUP BY user_id\n) u",
    ),
    ordered: false,
    hints: [
      "Counting each step on its own counts users who skipped steps (a buy with no view). You need one flag per user per step first.",
      "Collapse to one row per user with `MAX(CASE WHEN step = '…' THEN 1 ELSE 0 END)` for each step, then add the flags up.",
      "`SUM(v)`, `SUM(v * c)`, `SUM(v * c * b)` over that per-user subquery: a product of flags is 1 only when all earlier steps happened.",
    ],
    codex: ["case"],
    tables: ["pr_events"],
  },
  {
    id: "pr-lapsed",
    title: "Customers Who Drifted Away",
    taunt: "Win-back emails must go to customers who used to buy and stopped. Mine go to everyone, including the ones who bought yesterday.",
    task: "`pr_clients(id, name)` and `pr_buys(id, client_id, day)`. A client is **lapsed** if they bought at least once, but **not on any day >= 60**. Return the `name` of each lapsed client, ordered by `name`. (Clients who never bought are not lapsed.)",
    setup:
      "CREATE TABLE pr_clients (id INTEGER PRIMARY KEY, name VARCHAR(20) NOT NULL);\nCREATE TABLE pr_buys (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, day INTEGER NOT NULL);\nINSERT INTO pr_clients VALUES (1,'Ann'),(2,'Bo'),(3,'Cy'),(4,'Di');\nINSERT INTO pr_buys VALUES (1,1,10),(2,1,70),(3,2,20),(4,4,59);",
    hidden: "INSERT INTO pr_clients VALUES (5,'Ed'),(6,'Flo'),(7,'Gus');\nINSERT INTO pr_buys VALUES (5,5,60),(6,6,5),(7,6,61),(8,7,59),(9,7,12);",
    solution: same(
      "SELECT c.name\nFROM pr_clients c\nWHERE EXISTS (SELECT 1 FROM pr_buys b WHERE b.client_id = c.id)\n  AND NOT EXISTS (SELECT 1 FROM pr_buys b WHERE b.client_id = c.id AND b.day >= 60)\nORDER BY c.name",
    ),
    ordered: true,
    hints: [
      "Filtering old purchases (`day < 60`) keeps customers who also bought recently. 'Not on any later day' is a statement about the absence of rows.",
      "Two conditions on the same client: some purchase exists, and no purchase with `day >= 60` exists. `EXISTS` and `NOT EXISTS` say exactly that.",
      "`WHERE EXISTS (… client_id = c.id) AND NOT EXISTS (… client_id = c.id AND day >= 60)`. A `LEFT JOIN … IS NULL` anti-join works too, but only for the second condition.",
    ],
    codex: ["anti-join", "exists"],
    tables: ["pr_clients", "pr_buys"],
  },
  {
    id: "pr-rolling3",
    title: "Three-Day Rolling Sales",
    taunt: "Rolling three-day revenue, I was told. Mine silently reaches back a week whenever the shop was closed.",
    task: "`pr_sales(day, amount)` has **no row for days the shop was closed**. For each sales day return `day` and `rolling`: the sum of `amount` over **calendar days `day-2` to `day`** (so a gap really shortens the window). Order by `day`.",
    setup:
      "CREATE TABLE pr_sales (day INTEGER PRIMARY KEY, amount INTEGER NOT NULL);\nINSERT INTO pr_sales VALUES (1,10),(2,20),(4,5),(5,7),(8,3);",
    hidden: "INSERT INTO pr_sales VALUES (9,4),(10,6),(15,2);",
    solution: same("SELECT day, SUM(amount) OVER (ORDER BY day RANGE BETWEEN 2 PRECEDING AND CURRENT ROW) AS rolling\nFROM pr_sales\nORDER BY day"),
    ordered: true,
    hints: [
      "A window frame can count rows or measure distance in the ordering value. Which one matches 'the last three calendar days' when days are missing?",
      "`ROWS BETWEEN 2 PRECEDING …` counts the previous two stored rows, whatever their dates. `RANGE` compares the ordering value itself.",
      "`SUM(amount) OVER (ORDER BY day RANGE BETWEEN 2 PRECEDING AND CURRENT ROW)`: it takes rows whose `day` is within 2 of the current one.",
    ],
    codex: ["window-frames"],
    tables: ["pr_sales"],
  },
  {
    id: "pr-retention",
    title: "Who Came Back Tomorrow",
    taunt: "Growth wants day-1 retention by sign-up cohort. My numbers count people who were never new that day.",
    task: "`pr_logins(user_id, day)` may hold several rows for the same user and day. A user's **cohort day** is their first login day. For each cohort day return `cohort_day`, `users` (users in the cohort) and `retained` (cohort users who logged in on exactly **cohort day + 1**), ordered by `cohort_day`.",
    setup:
      "CREATE TABLE pr_logins (user_id INTEGER NOT NULL, day INTEGER NOT NULL);\nINSERT INTO pr_logins VALUES (1,1),(1,2),(1,2),(2,1),(3,1),(3,2),(3,3),(4,2),(4,3),(5,2);",
    hidden: "INSERT INTO pr_logins VALUES (6,3),(6,4),(7,3),(8,4),(8,4);",
    solution: same(
      "SELECT f.d0 AS cohort_day,\n       COUNT(DISTINCT f.user_id) AS users,\n       COUNT(DISTINCT l.user_id) AS retained\nFROM (SELECT user_id, MIN(day) AS d0 FROM pr_logins GROUP BY user_id) f\nLEFT JOIN pr_logins l ON l.user_id = f.user_id AND l.day = f.d0 + 1\nGROUP BY f.d0\nORDER BY f.d0",
    ),
    ordered: true,
    hints: [
      "A cohort is fixed by each user's first day, not by the day you happen to look at. Compute that first.",
      "Build one row per user with `MIN(day)`, then `LEFT JOIN` the logins on the same user and `day = first day + 1` so cohorts with nobody back still appear.",
      "Count with `COUNT(DISTINCT …)` on both sides: duplicate login rows would otherwise inflate `users` and `retained`.",
    ],
    codex: ["outer-join", "group-by"],
    tables: ["pr_logins"],
  },
  {
    id: "pr-sessions",
    title: "Where Does a Session End",
    taunt: "A session is a burst of clicks. Mine cuts the clock into fixed half-hour boxes and splits busy people in two.",
    task: "`pr_clicks(id, user_id, minute)`. For each user, order their clicks by `minute`; a click starts a **new session** if it is the user's first, or more than **30 minutes** after their previous click (a gap of exactly 30 stays in the same session). Return `user_id` and `sessions`, ordered by `user_id`.",
    setup:
      "CREATE TABLE pr_clicks (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, minute INTEGER NOT NULL);\nINSERT INTO pr_clicks VALUES (1,1,200),(2,1,0),(3,1,10),(4,1,60),(5,1,50),(6,2,5),(7,2,35),(8,3,100);",
    hidden: "INSERT INTO pr_clicks VALUES (9,4,0),(10,4,30),(11,4,60),(12,4,90),(13,5,10),(14,5,41);",
    solution: same(
      "SELECT user_id, SUM(CASE WHEN prev IS NULL OR minute - prev > 30 THEN 1 ELSE 0 END) AS sessions\nFROM (\n  SELECT user_id, minute, LAG(minute) OVER (PARTITION BY user_id ORDER BY minute) AS prev\n  FROM pr_clicks\n) t\nGROUP BY user_id\nORDER BY user_id",
    ),
    ordered: true,
    hints: [
      "Fixed time buckets cannot express 'a gap since the previous click'. Look at each click next to the one before it.",
      "`LAG(minute) OVER (PARTITION BY user_id ORDER BY minute)` gives the previous click time; order by `minute`, not by `id`.",
      "Flag a click as 1 when `prev IS NULL OR minute - prev > 30`, else 0, and `SUM` the flags per user.",
    ],
    codex: ["lag-lead"],
    tables: ["pr_clicks"],
  },
  {
    id: "pr-overlap",
    title: "Double Booked Rooms",
    taunt: "Two meetings in one room at the same time. My check flags a meeting that starts the moment another one ends.",
    task: "`pr_bookings(id, room, start_h, end_h)` holds half-open slots: a booking occupies `[start_h, end_h)`, so one that ends at 12 and one that starts at 12 do **not** overlap. Return each **overlapping pair in the same room** once as `a_id`, `b_id` with `a_id < b_id`, ordered by `a_id`, `b_id`.",
    setup:
      "CREATE TABLE pr_bookings (id INTEGER PRIMARY KEY, room VARCHAR(5) NOT NULL, start_h INTEGER NOT NULL, end_h INTEGER NOT NULL);\nINSERT INTO pr_bookings VALUES (1,'R1',9,11),(2,'R1',10,12),(3,'R1',12,14),(4,'R2',9,10),(5,'R2',9,10),(6,'R3',9,12);",
    hidden: "INSERT INTO pr_bookings VALUES (7,'R1',8,20),(8,'R2',10,11),(9,'R3',12,13);",
    solution: same(
      "SELECT a.id AS a_id, b.id AS b_id\nFROM pr_bookings a\nJOIN pr_bookings b ON a.room = b.room AND a.id < b.id\nWHERE a.start_h < b.end_h AND b.start_h < a.end_h\nORDER BY a.id, b.id",
    ),
    ordered: true,
    hints: [
      "Overlap needs two bookings, so join the table to itself. Which condition keeps each pair once and never pairs a booking with itself?",
      "Two slots overlap exactly when each one starts before the other ends. Think about whether the comparison is strict or not for half-open slots.",
      "`a.start_h < b.end_h AND b.start_h < a.end_h`, with `a.room = b.room AND a.id < b.id` in the join. Using `<=` would flag back-to-back slots.",
    ],
    codex: ["self-join"],
    tables: ["pr_bookings"],
  },
  {
    id: "pr-pivot",
    title: "Quarters in Columns",
    taunt: "The board wants one row per region and a column per quarter. I have a tall list and a headache.",
    task: "`pr_qsales(id, region, quarter, amount)` (quarter is 1 to 4) has one or more rows per region and quarter. Return one row per region with `region`, `q1`, `q2`, `q3`, `q4`, each the **sum** of that quarter's amounts, **0** when the region had no sales that quarter. Order by `region`.",
    setup:
      "CREATE TABLE pr_qsales (id INTEGER PRIMARY KEY, region VARCHAR(5) NOT NULL, quarter INTEGER NOT NULL, amount INTEGER NOT NULL);\nINSERT INTO pr_qsales VALUES (1,'N',1,100),(2,'N',1,50),(3,'N',2,70),(4,'S',2,30),(5,'S',4,10),(6,'E',3,5);",
    hidden: "INSERT INTO pr_qsales VALUES (7,'E',1,8),(8,'E',1,2),(9,'W',4,9),(10,'S',2,20);",
    solution: same(
      "SELECT region,\n       SUM(CASE WHEN quarter = 1 THEN amount ELSE 0 END) AS q1,\n       SUM(CASE WHEN quarter = 2 THEN amount ELSE 0 END) AS q2,\n       SUM(CASE WHEN quarter = 3 THEN amount ELSE 0 END) AS q3,\n       SUM(CASE WHEN quarter = 4 THEN amount ELSE 0 END) AS q4\nFROM pr_qsales\nGROUP BY region\nORDER BY region",
    ),
    ordered: true,
    hints: [
      "Turn each quarter into its own column by letting only that quarter's rows contribute to the column.",
      "A conditional aggregate: `SUM(CASE WHEN quarter = 1 THEN amount ELSE 0 END)`, repeated for each quarter, with `GROUP BY region`.",
      "Use `SUM`, not `MAX`: a region can have several rows in one quarter, and `ELSE 0` is what turns an empty quarter into 0 instead of NULL.",
    ],
    codex: ["pivot", "case"],
    tables: ["pr_qsales"],
  },
  {
    id: "pr-median",
    title: "The Typical Score",
    taunt: "One monster score drags every team's average up. Give me the median per team, the number that doesn't care.",
    task: "`pr_scores(id, team, score)`. Return each team's **median** `score` as `median` (for an even number of scores, the average of the two middle values). Return `team`, `median`, ordered by `team`.",
    setup:
      "CREATE TABLE pr_scores (id INTEGER PRIMARY KEY, team VARCHAR(5) NOT NULL, score INTEGER NOT NULL);\nINSERT INTO pr_scores VALUES (1,'A',10),(2,'A',20),(3,'A',30),(4,'A',100),(5,'B',5),(6,'B',7),(7,'B',9),(8,'C',4);",
    hidden: "INSERT INTO pr_scores VALUES (9,'A',50),(10,'B',8),(11,'D',1),(12,'D',2),(13,'D',90);",
    solution: same(
      "SELECT team, PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY score) AS median\nFROM pr_scores\nGROUP BY team\nORDER BY team",
    ),
    ordered: true,
    hints: [
      "`AVG` is the mean, and one outlier moves it. The median is the 50th percentile of the sorted values.",
      "Both PostgreSQL and Oracle have an ordered-set aggregate for it, written with `WITHIN GROUP (ORDER BY …)`.",
      "`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY score)` with `GROUP BY team`. It interpolates between the two middle values for an even count; `PERCENTILE_DISC` would pick one of them.",
    ],
    codex: ["aggregates"],
    tables: ["pr_scores"],
  },
  {
    id: "pr-islands",
    title: "Streaks and Gaps",
    taunt: "A streak is days in a row. Mine reports one giant streak from the first day to the last, gaps and all.",
    task: "`pr_active(user_id, day)` has one row per user per active day. A **streak** is a maximal run of consecutive days. Return one row per streak: `user_id`, `start_day`, `end_day`, `len` (days in it), ordered by `user_id`, `start_day`.",
    setup:
      "CREATE TABLE pr_active (user_id INTEGER NOT NULL, day INTEGER NOT NULL, PRIMARY KEY (user_id, day));\nINSERT INTO pr_active VALUES (1,1),(1,2),(1,3),(1,5),(1,6),(1,9),(2,4),(2,5);",
    hidden: "INSERT INTO pr_active VALUES (1,10),(3,1),(3,3),(3,5),(2,7);",
    solution: same(
      "SELECT user_id, MIN(day) AS start_day, MAX(day) AS end_day, COUNT(*) AS len\nFROM (\n  SELECT user_id, day, day - ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY day) AS grp\n  FROM pr_active\n) t\nGROUP BY user_id, grp\nORDER BY user_id, start_day",
    ),
    ordered: true,
    hints: [
      "`MIN(day)` and `MAX(day)` per user ignore gaps. You need a value that stays the same inside a run and changes after a gap.",
      "Number each user's days with `ROW_NUMBER()`. Inside a run, `day` and the row number rise together, so their difference is constant.",
      "Group by `user_id` and `day - ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY day)`, then take `MIN`, `MAX` and `COUNT` per group.",
    ],
    codex: ["ranking", "window-functions"],
    tables: ["pr_active"],
  },
  {
    id: "pr-second-pay",
    title: "The Runner-Up Salary",
    taunt: "Everybody asks for the second highest salary. My answer is 200, the same number as the first.",
    task: "`pr_pay(id, name, salary)`. Return the **second highest distinct salary** as `second_pay`. Several people can share a salary, and the answer is `NULL` when fewer than two distinct salaries exist. Exactly one row.",
    setup:
      "CREATE TABLE pr_pay (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL, salary INTEGER NOT NULL);\nINSERT INTO pr_pay VALUES (1,'Ann',100),(2,'Bo',200),(3,'Cy',200),(4,'Di',150);",
    hidden: "INSERT INTO pr_pay VALUES (5,'Ed',250),(6,'Flo',250);",
    solution: same("SELECT MAX(salary) AS second_pay\nFROM pr_pay\nWHERE salary < (SELECT MAX(salary) FROM pr_pay)"),
    hints: [
      "Sorting and skipping one row skips one **row**, not one **value**. Ties on the top salary break that idea.",
      "Think of it as: the largest salary that is smaller than the largest salary.",
      "`SELECT MAX(salary) … WHERE salary < (SELECT MAX(salary) FROM pr_pay)`. An aggregate with no matching rows yields one `NULL` row, which is the answer you want. `DENSE_RANK() = 2` also works but needs a wrapper.",
    ],
    codex: ["scalar-subquery", "aggregates"],
    tables: ["pr_pay"],
  },
  {
    id: "pr-never-ordered",
    title: "Shelf Warmers",
    taunt: "Find the items nobody ever ordered. My list comes back empty, so apparently the whole shop sells out.",
    task: "`pr_items(id, name)` and `pr_lines(id, item_id)`; a line is one item on an order, and `item_id` can be `NULL` for a custom line. Return the `name` of every item that appears in **no** line, ordered by `name`.",
    setup:
      "CREATE TABLE pr_items (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL);\nCREATE TABLE pr_lines (id INTEGER PRIMARY KEY, item_id INTEGER);\nINSERT INTO pr_items VALUES (1,'Pen'),(2,'Ink'),(3,'Pad'),(4,'Cap');\nINSERT INTO pr_lines VALUES (1,1),(2,1),(3,3),(4,NULL);",
    hidden: "INSERT INTO pr_items VALUES (5,'Axe');\nINSERT INTO pr_lines VALUES (5,4),(6,NULL);",
    solution: same("SELECT i.name\nFROM pr_items i\nWHERE NOT EXISTS (SELECT 1 FROM pr_lines l WHERE l.item_id = i.id)\nORDER BY i.name"),
    ordered: true,
    hints: [
      "You want items with **no** matching line, an anti-join. `NOT IN (SELECT item_id …)` looks natural, so check what a `NULL` in that list does to it.",
      "`NOT EXISTS` with a correlated subquery never trips over `NULL`. A `LEFT JOIN … WHERE l.id IS NULL` works too.",
      "`WHERE NOT EXISTS (SELECT 1 FROM pr_lines l WHERE l.item_id = i.id)`, then `ORDER BY name`.",
    ],
    codex: ["anti-join", "not-in-null"],
    tables: ["pr_items", "pr_lines"],
  },
  {
    id: "pr-paid-more",
    title: "Paid More Than the Boss",
    taunt: "Who earns more than their own manager? I compared everybody to the company average, and half the floor showed up.",
    task: "`pr_emp(id, name, salary, mgr_id)`; `mgr_id` points at another row, or is `NULL` for the top boss. Return the `name` of every employee whose salary is **strictly higher than their direct manager's**, ordered by `name`.",
    setup:
      "CREATE TABLE pr_emp (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL, salary INTEGER NOT NULL, mgr_id INTEGER);\nINSERT INTO pr_emp VALUES (1,'Boss',100,NULL),(2,'Ann',120,1),(3,'Bo',80,1),(4,'Cy',110,2),(5,'Di',130,2);",
    hidden: "INSERT INTO pr_emp VALUES (6,'Ed',200,5),(7,'Fay',150,3);",
    solution: same("SELECT e.name\nFROM pr_emp e\nJOIN pr_emp m ON m.id = e.mgr_id\nWHERE e.salary > m.salary\nORDER BY e.name"),
    ordered: true,
    hints: [
      "Each row needs to be compared with another row of the same table. That calls for a self-join.",
      "Join the table to itself on `m.id = e.mgr_id`, with `e` for the employee and `m` for the manager. The boss has no manager and drops out of an inner join.",
      "`… JOIN pr_emp m ON m.id = e.mgr_id WHERE e.salary > m.salary ORDER BY e.name`.",
    ],
    codex: ["self-join"],
    tables: ["pr_emp"],
  },
  {
    id: "pr-latest-status",
    title: "Where Is My Order",
    taunt: "The status log keeps every change. I asked for the current status per order and got whatever sorts last in the alphabet.",
    task: "`pr_status(id, order_id, status, at_min)` is an append-only log; each order has one row per change, with distinct `at_min`. Return each order's **current status** (the row with the greatest `at_min`): `order_id`, `status`, ordered by `order_id`.",
    setup:
      "CREATE TABLE pr_status (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, status VARCHAR(12) NOT NULL, at_min INTEGER NOT NULL);\nINSERT INTO pr_status VALUES (1,10,'new',1),(2,10,'paid',5),(3,10,'shipped',9),(4,11,'new',2),(5,11,'cancelled',3),(6,12,'new',4);",
    hidden: "INSERT INTO pr_status VALUES (7,12,'paid',6),(8,13,'paid',2),(9,13,'new',7);",
    solution: same(
      "SELECT order_id, status FROM (\n  SELECT order_id, status,\n         ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY at_min DESC) AS rn\n  FROM pr_status\n) t\nWHERE rn = 1\nORDER BY order_id",
    ),
    ordered: true,
    hints: [
      "`MAX(status)` picks the last value in **alphabetical** order, not the latest in time.",
      "You need the whole latest row per order. Number each order's rows from newest to oldest and keep number 1.",
      "`ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY at_min DESC)` in a subquery, then `WHERE rn = 1`.",
    ],
    codex: ["top-n-per-group", "ranking"],
    tables: ["pr_status"],
  },
  {
    id: "pr-mom",
    title: "Month Over Month",
    taunt: "Finance wants the change from last month. My report subtracts next month, so every drop looks like growth.",
    task: "`pr_monthly(month_no, revenue)` has one row per month. Return `month_no`, `revenue` and `change`, the revenue **minus the previous month's revenue**, ordered by `month_no`. The first month has no previous one, so its `change` is `NULL`.",
    setup:
      "CREATE TABLE pr_monthly (month_no INTEGER PRIMARY KEY, revenue INTEGER NOT NULL);\nINSERT INTO pr_monthly VALUES (1,100),(2,130),(3,90),(4,90);",
    hidden: "INSERT INTO pr_monthly VALUES (5,200),(6,150);",
    solution: same("SELECT month_no, revenue, revenue - LAG(revenue) OVER (ORDER BY month_no) AS change\nFROM pr_monthly\nORDER BY month_no"),
    ordered: true,
    hints: [
      "You need a value from another row of the same result: a window function that looks backwards.",
      "`LAG(revenue)` gives the previous row's revenue in the window order, and `NULL` on the first row. `LEAD` looks the other way.",
      "`revenue - LAG(revenue) OVER (ORDER BY month_no) AS change`. The `NULL` for month 1 falls out for free.",
    ],
    codex: ["lag-lead"],
    tables: ["pr_monthly"],
  },
  {
    id: "pr-share",
    title: "Slice of the Budget",
    taunt: "Show each department's share of total spend. My shares come out as whole numbers, and they never add up.",
    task: "`pr_cost(id, dept, amount)`. Return `dept` and `pct`, the department's **percentage of the total spend rounded to 1 decimal** (for example 62.5), ordered by `pct` descending, then `dept`.",
    setup:
      "CREATE TABLE pr_cost (id INTEGER PRIMARY KEY, dept VARCHAR(10) NOT NULL, amount INTEGER NOT NULL);\nINSERT INTO pr_cost VALUES (1,'eng',200),(2,'eng',100),(3,'ops',130),(4,'hr',50);",
    hidden: "INSERT INTO pr_cost VALUES (5,'hr',70);",
    solution: same(
      "SELECT dept, ROUND(100.0 * SUM(amount) / SUM(SUM(amount)) OVER (), 1) AS pct\nFROM pr_cost\nGROUP BY dept\nORDER BY pct DESC, dept",
    ),
    ordered: true,
    hints: [
      "Two levels of totals: one per department and one for everything. A window function can give the grand total next to grouped rows.",
      "Aggregates run first, then windows run over the grouped rows, so `SUM(SUM(amount)) OVER ()` is the grand total. Watch integer division: start from `100.0`.",
      "`ROUND(100.0 * SUM(amount) / SUM(SUM(amount)) OVER (), 1)` with `GROUP BY dept`.",
    ],
    codex: ["window-functions", "group-by"],
    tables: ["pr_cost"],
  },
  {
    id: "pr-mutual",
    title: "Friends Both Ways",
    taunt: "Show me who follows each other. My report lists every friendship twice, so the growth team thinks we doubled overnight.",
    task: "`pr_follows(follower, followee)` holds one row per follow (ids of users, no repeated rows). Return each **mutual pair** (both follow each other) exactly **once**, as `user_a`, `user_b` with `user_a` the smaller id, ordered by `user_a`, then `user_b`.",
    setup:
      "CREATE TABLE pr_follows (follower INTEGER NOT NULL, followee INTEGER NOT NULL, PRIMARY KEY (follower, followee));\nINSERT INTO pr_follows VALUES (1,2),(2,1),(1,3),(3,4),(4,3),(5,1);",
    hidden: "INSERT INTO pr_follows VALUES (5,2),(2,5),(6,6),(4,1);",
    solution: same(
      "SELECT a.follower AS user_a, a.followee AS user_b\nFROM pr_follows a\nJOIN pr_follows b ON b.follower = a.followee AND b.followee = a.follower\nWHERE a.follower < a.followee\nORDER BY user_a, user_b",
    ),
    ordered: true,
    hints: [
      "A mutual follow is two rows that mirror each other. Join the table to itself.",
      "Match `b.follower = a.followee` **and** `b.followee = a.follower`. That finds every pair from both ends.",
      "Keep one end only with `WHERE a.follower < a.followee`. It also drops anyone who follows themselves.",
    ],
    codex: ["self-join"],
    tables: ["pr_follows"],
  },
  {
    id: "pr-low-bonus",
    title: "The Missing Bonus",
    taunt: "Who is owed a top-up? I listed the small bonuses and forgot everyone who never got one at all.",
    task: "`pr_crew(id, name)` and `pr_bonus(crew_id, amount)`; a person has at most one bonus row. Return `name` and `amount` for everyone whose bonus is **below 1000 or who has no bonus** (their `amount` is `NULL`), ordered by `name`.",
    setup:
      "CREATE TABLE pr_crew (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL);\nCREATE TABLE pr_bonus (crew_id INTEGER PRIMARY KEY, amount INTEGER NOT NULL);\nINSERT INTO pr_crew VALUES (1,'Ann'),(2,'Bo'),(3,'Cy'),(4,'Di');\nINSERT INTO pr_bonus VALUES (1,2000),(2,500),(4,1000);",
    hidden: "INSERT INTO pr_crew VALUES (5,'Ed'),(6,'Al');\nINSERT INTO pr_bonus VALUES (6,999);",
    solution: same(
      "SELECT c.name, b.amount\nFROM pr_crew c\nLEFT JOIN pr_bonus b ON b.crew_id = c.id\nWHERE b.amount < 1000 OR b.amount IS NULL\nORDER BY c.name",
    ),
    ordered: true,
    hints: [
      "An inner join only keeps people who have a bonus row. Which join keeps everyone?",
      "After a `LEFT JOIN`, people without a bonus have `NULL` in `amount`, and `NULL < 1000` is not true.",
      "`LEFT JOIN pr_bonus … WHERE b.amount < 1000 OR b.amount IS NULL`.",
    ],
    codex: ["outer-join", "null"],
    tables: ["pr_crew", "pr_bonus"],
  },
  {
    id: "pr-bought-all",
    title: "Collected the Whole Set",
    taunt: "Reward the customers who bought the entire catalogue. My query rewarded someone who bought the same mug three times.",
    task: "`pr_catalog(id, name)` lists the products and `pr_buys_log(id, customer, product_id)` lists purchases (repeats happen; every `product_id` is in the catalogue). Return each `customer` who has bought **every** product in the catalogue, ordered by `customer`.",
    setup:
      "CREATE TABLE pr_catalog (id INTEGER PRIMARY KEY, name VARCHAR(10) NOT NULL);\nCREATE TABLE pr_buys_log (id INTEGER PRIMARY KEY, customer VARCHAR(10) NOT NULL, product_id INTEGER NOT NULL);\nINSERT INTO pr_catalog VALUES (1,'mug'),(2,'cap'),(3,'pin');\nINSERT INTO pr_buys_log VALUES (1,'Ann',1),(2,'Ann',2),(3,'Ann',3),(4,'Bo',1),(5,'Bo',1),(6,'Bo',1),(7,'Cy',1),(8,'Cy',2);",
    hidden: "INSERT INTO pr_buys_log VALUES (9,'Di',3),(10,'Di',2),(11,'Di',1),(12,'Di',1),(13,'Ed',2),(14,'Ed',2),(15,'Ed',3);",
    solution: same(
      "SELECT customer\nFROM pr_buys_log\nGROUP BY customer\nHAVING COUNT(DISTINCT product_id) = (SELECT COUNT(*) FROM pr_catalog)\nORDER BY customer",
    ),
    ordered: true,
    hints: [
      "'Every product' means a customer's set of products is as large as the catalogue.",
      "Group by `customer` and compare a count in `HAVING` with `(SELECT COUNT(*) FROM pr_catalog)`.",
      "Count **different** products: `HAVING COUNT(DISTINCT product_id) = (SELECT COUNT(*) FROM pr_catalog)`. `COUNT(*)` counts repeat purchases.",
    ],
    codex: ["having", "aggregates", "scalar-subquery"],
    tables: ["pr_catalog", "pr_buys_log"],
  },
  {
    id: "pr-asof",
    title: "The Price on the Day",
    taunt: "Bill every sale at the price that applied that day. My invoice has more lines than there were sales.",
    task: "`pr_prices(product, from_day, price)` records price changes: a price applies from `from_day` until the next change. `pr_sold(id, product, day, qty)` lists sales; every sale has a price in effect. Return each sale's `id` and `total` (`qty` times the price in effect on its `day`), ordered by `id`.",
    setup:
      "CREATE TABLE pr_prices (product VARCHAR(5) NOT NULL, from_day INTEGER NOT NULL, price INTEGER NOT NULL, PRIMARY KEY (product, from_day));\nCREATE TABLE pr_sold (id INTEGER PRIMARY KEY, product VARCHAR(5) NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL);\nINSERT INTO pr_prices VALUES ('tea',1,10),('tea',5,12),('tea',9,11),('jam',1,30),('jam',7,35);\nINSERT INTO pr_sold VALUES (1,'tea',2,1),(2,'tea',5,2),(3,'tea',10,3),(4,'jam',6,1),(5,'jam',8,2);",
    hidden: "INSERT INTO pr_sold VALUES (6,'tea',8,1),(7,'jam',7,1),(8,'tea',1,4);",
    solution: same(
      "SELECT s.id, s.qty * p.price AS total\nFROM pr_sold s\nJOIN pr_prices p ON p.product = s.product\n AND p.from_day = (SELECT MAX(p2.from_day) FROM pr_prices p2\n                   WHERE p2.product = s.product AND p2.from_day <= s.day)\nORDER BY s.id",
    ),
    ordered: true,
    hints: [
      "Joining on `from_day <= day` matches every earlier price, not only the current one.",
      "Among the price rows at or before the sale day, you want the one with the greatest `from_day`.",
      "Add `p.from_day = (SELECT MAX(p2.from_day) FROM pr_prices p2 WHERE p2.product = s.product AND p2.from_day <= s.day)`. A `ROW_NUMBER()` per sale works too.",
    ],
    codex: ["correlated-subquery", "inner-join"],
    tables: ["pr_prices", "pr_sold"],
  },
  {
    id: "pr-merge",
    title: "Merge the Busy Blocks",
    taunt: "Collapse the calendar into busy blocks. A short meeting inside a long one split my block in two.",
    task: "`pr_spans(id, start_min, end_min)` holds meetings as half-open intervals `[start_min, end_min)`. **Merge** all meetings that overlap or touch and return one row per busy block: `start_min`, `end_min`, ordered by `start_min`.",
    setup:
      "CREATE TABLE pr_spans (id INTEGER PRIMARY KEY, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL);\nINSERT INTO pr_spans VALUES (1,0,60),(2,10,20),(3,30,40),(4,60,75),(5,90,100);",
    hidden: "INSERT INTO pr_spans VALUES (6,95,130),(7,200,210),(8,98,99),(9,120,125);",
    solution: same(
      "SELECT MIN(start_min) AS start_min, MAX(end_min) AS end_min\nFROM (\n  SELECT start_min, end_min, SUM(is_new) OVER (ORDER BY start_min, id) AS block\n  FROM (\n    SELECT id, start_min, end_min,\n           CASE WHEN start_min <= MAX(end_min) OVER (ORDER BY start_min, id\n                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) THEN 0 ELSE 1 END AS is_new\n    FROM pr_spans\n  ) f\n) g\nGROUP BY block\nORDER BY start_min",
    ),
    ordered: true,
    hints: [
      "Sort by start. A meeting opens a new block only if it starts after **everything** before it has ended.",
      "The previous row's end is not enough. Take the running `MAX(end_min)` over all earlier rows (`ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING`).",
      "Flag each new block with 1, turn the flags into block numbers with a running `SUM`, then `GROUP BY` the block and take `MIN(start_min)`, `MAX(end_min)`.",
    ],
    codex: ["window-frames", "running-totals"],
    tables: ["pr_spans"],
  },
  {
    id: "pr-peak",
    title: "Peak Load",
    taunt: "How many calls were live at once, at worst? I counted everything that overlapped the longest call and bought far too many lines.",
    task: "`pr_calls(id, start_min, end_min)` holds calls as half-open intervals `[start_min, end_min)`, so a call ending at minute 20 does not overlap one starting at 20. Return one row, `peak`: the **largest number of calls in progress at the same moment**.",
    setup:
      "CREATE TABLE pr_calls (id INTEGER PRIMARY KEY, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL);\nINSERT INTO pr_calls VALUES (1,0,100),(2,10,20),(3,20,30),(4,40,50);",
    hidden: "INSERT INTO pr_calls VALUES (5,45,60),(6,47,48),(7,100,110);",
    solution: same(
      "SELECT MAX(live) AS peak\nFROM (\n  SELECT SUM(delta) OVER (ORDER BY at_min, delta) AS live\n  FROM (\n    SELECT start_min AS at_min, 1 AS delta FROM pr_calls\n    UNION ALL\n    SELECT end_min, -1 FROM pr_calls\n  ) e\n) r",
    ),
    ordered: true,
    hints: [
      "The number of live calls only changes when a call starts or ends.",
      "Turn each call into two events, `+1` at its start and `-1` at its end (`UNION ALL`), then take a running sum over time.",
      "Order the running sum by time **and** delta, so ends come before starts at the same minute, then take `MAX`.",
    ],
    codex: ["running-totals", "set-operators"],
    tables: ["pr_calls"],
  },
];

/** Plausible wrong attempts. Each runs, and each is graded wrong on the visible data. */
export const PRACTICE_NAIVE: Record<string, string> = {
  "pr-dedupe": "SELECT MIN(id) AS id, email FROM pr_signups GROUP BY email ORDER BY id",
  "pr-running-balance": "SELECT id, acct, SUM(amount) OVER (ORDER BY id) AS balance FROM pr_ledger ORDER BY id",
  "pr-top2-dept": "SELECT dept, name, salary FROM pr_staff ORDER BY salary DESC, id LIMIT 2",
  "pr-funnel":
    "SELECT COUNT(DISTINCT CASE WHEN step = 'view' THEN user_id END) AS viewed, COUNT(DISTINCT CASE WHEN step = 'cart' THEN user_id END) AS carted, COUNT(DISTINCT CASE WHEN step = 'buy' THEN user_id END) AS bought FROM pr_events",
  "pr-lapsed": "SELECT DISTINCT c.name FROM pr_clients c JOIN pr_buys b ON b.client_id = c.id WHERE b.day < 60 ORDER BY c.name",
  "pr-rolling3": "SELECT day, SUM(amount) OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS rolling FROM pr_sales ORDER BY day",
  "pr-retention":
    "SELECT a.day AS cohort_day, COUNT(DISTINCT a.user_id) AS users, COUNT(DISTINCT b.user_id) AS retained FROM pr_logins a LEFT JOIN pr_logins b ON b.user_id = a.user_id AND b.day = a.day + 1 GROUP BY a.day ORDER BY a.day",
  "pr-sessions": "SELECT user_id, COUNT(DISTINCT minute / 30) AS sessions FROM pr_clicks GROUP BY user_id ORDER BY user_id",
  "pr-overlap":
    "SELECT a.id AS a_id, b.id AS b_id FROM pr_bookings a JOIN pr_bookings b ON a.room = b.room AND a.id < b.id WHERE a.start_h <= b.end_h AND b.start_h <= a.end_h ORDER BY a.id, b.id",
  "pr-pivot":
    "SELECT region, MAX(CASE WHEN quarter = 1 THEN amount ELSE 0 END) AS q1, MAX(CASE WHEN quarter = 2 THEN amount ELSE 0 END) AS q2, MAX(CASE WHEN quarter = 3 THEN amount ELSE 0 END) AS q3, MAX(CASE WHEN quarter = 4 THEN amount ELSE 0 END) AS q4 FROM pr_qsales GROUP BY region ORDER BY region",
  "pr-median": "SELECT team, AVG(score) AS median FROM pr_scores GROUP BY team ORDER BY team",
  "pr-islands": "SELECT user_id, MIN(day) AS start_day, MAX(day) AS end_day, COUNT(*) AS len FROM pr_active GROUP BY user_id ORDER BY user_id, start_day",
  "pr-second-pay": "SELECT salary AS second_pay FROM pr_pay ORDER BY salary DESC LIMIT 1 OFFSET 1",
  "pr-never-ordered": "SELECT name FROM pr_items WHERE id NOT IN (SELECT item_id FROM pr_lines) ORDER BY name",
  "pr-paid-more": "SELECT name FROM pr_emp WHERE salary > (SELECT AVG(salary) FROM pr_emp) ORDER BY name",
  "pr-latest-status": "SELECT order_id, MAX(status) AS status FROM pr_status GROUP BY order_id ORDER BY order_id",
  "pr-mom": "SELECT month_no, revenue, revenue - LEAD(revenue) OVER (ORDER BY month_no) AS change FROM pr_monthly ORDER BY month_no",
  "pr-share": "SELECT dept, 100 * SUM(amount) / SUM(SUM(amount)) OVER () AS pct FROM pr_cost GROUP BY dept ORDER BY pct DESC, dept",
  "pr-mutual": "SELECT a.follower AS user_a, a.followee AS user_b FROM pr_follows a JOIN pr_follows b ON b.follower = a.followee AND b.followee = a.follower ORDER BY user_a, user_b",
  "pr-low-bonus": "SELECT c.name, b.amount FROM pr_crew c JOIN pr_bonus b ON b.crew_id = c.id WHERE b.amount < 1000 ORDER BY c.name",
  "pr-bought-all": "SELECT customer FROM pr_buys_log GROUP BY customer HAVING COUNT(*) = (SELECT COUNT(*) FROM pr_catalog) ORDER BY customer",
  "pr-asof": "SELECT s.id, s.qty * p.price AS total FROM pr_sold s JOIN pr_prices p ON p.product = s.product AND p.from_day <= s.day ORDER BY s.id",
  "pr-merge": "SELECT MIN(start_min) AS start_min, MAX(end_min) AS end_min FROM (SELECT start_min, end_min, SUM(is_new) OVER (ORDER BY start_min, id) AS block FROM (SELECT id, start_min, end_min, CASE WHEN start_min <= LAG(end_min) OVER (ORDER BY start_min, id) THEN 0 ELSE 1 END AS is_new FROM pr_spans) f) g GROUP BY block ORDER BY start_min",
  "pr-peak": "SELECT MAX(c) AS peak FROM (SELECT a.id, COUNT(*) AS c FROM pr_calls a JOIN pr_calls b ON a.start_min < b.end_min AND b.start_min < a.end_min GROUP BY a.id) t",
};
