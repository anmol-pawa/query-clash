import type { Mission } from "../types";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * K2 mission count push, batch a: six screens real products run (dedupe, running balance, top-N per group,
 * funnel, lapsed customers, rolling window). Tables are prefixed `pr_`. Each has hidden data and a naive query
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
};
