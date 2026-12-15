import type { Mission } from "../types";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * K2 mission count push, batches a and b: twelve screens real products run (dedupe, running balance, top-N per group,
 * funnel, lapsed customers, rolling window; retention, sessions, overlap, pivot, median, islands). Tables are prefixed `pr_`. Each has hidden data and a naive query
 * in `PRACTICE_NAIVE` that tests assert fails. Not yet wired into a chapter or mode.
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
};
