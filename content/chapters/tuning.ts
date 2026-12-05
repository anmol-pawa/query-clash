import type { Chapter, Mission } from "../types";
import { INDEX_SCANS, SEQ_SCAN } from "@/lib/db/planRules";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * Chapter 15, "Query tuning with EXPLAIN" (missions only; wired in by J3d).
 * These missions are graded twice: the rows must match, then the PostgreSQL `EXPLAIN (FORMAT JSON)` plan must
 * satisfy `Mission.plan`. Each builds a 30 000 to 40 000 row table with `generate_series` (deterministic, no
 * `random()`), far enough above the seq/index crossover that the planner's choice is clear. Plans are checked
 * against PostgreSQL's planner only: Oracle's optimizer decides differently, so the Oracle form of each solution
 * is checked for the same rows, not for the same plan.
 */
export const TUNING_MISSIONS: Mission[] = [
  {
    id: "c15-sargable",
    title: "Make It Sargable",
    taunt: "You wrapped the column in a function. Now my index cannot see it. Read every row, little query.",
    task: "The table `shop_orders(id, customer_id, created_at)` has 30 000 rows and an **index on `created_at`**. List the `id` of every order placed in **March 2026** (from `2026-03-01 00:00:00` up to, not including, `2026-04-01 00:00:00`), sorted by `id`. The planner must be able to use the index: no `Seq Scan` on `shop_orders`.",
    setup:
      "CREATE TABLE shop_orders AS SELECT g AS id, (g * 7919) % 3000 AS customer_id, TIMESTAMP '2025-01-01 00:00:00' + (((g * 7919) % 20000) || ' hours')::interval AS created_at FROM generate_series(1, 30000) g;\nALTER TABLE shop_orders ADD PRIMARY KEY (id);\nCREATE INDEX shop_orders_created ON shop_orders (created_at);",
    hidden:
      "INSERT INTO shop_orders VALUES (30001, 1, TIMESTAMP '2026-03-01 00:00:00'), (30002, 1, TIMESTAMP '2026-04-01 00:00:00'), (30003, 1, TIMESTAMP '2026-03-31 23:30:00'), (30004, 1, TIMESTAMP '2026-02-28 23:59:59');",
    solution: same(
      "SELECT id FROM shop_orders WHERE created_at >= TIMESTAMP '2026-03-01 00:00:00' AND created_at < TIMESTAMP '2026-04-01 00:00:00' ORDER BY id",
    ),
    ordered: true,
    plan: {
      why: "A function around the indexed column hides it from the index, so the database reads and tests every row.",
      forbid: [{ node: SEQ_SCAN, relation: "shop_orders" }],
      require: [{ node: INDEX_SCANS, relation: "shop_orders" }],
    },
    hints: [
      "`EXTRACT(MONTH FROM created_at) = 3` works, but the index is sorted by `created_at`, not by its month. The database cannot use it for a computed value.",
      "Leave the column bare and move the work to the constants: a range with a lower bound that is included and an upper bound that is not.",
      "WHERE created_at >= TIMESTAMP '2026-03-01 00:00:00' AND created_at < TIMESTAMP '2026-04-01 00:00:00'. Half-open ranges also keep an order at 23:59:59.5 inside March, which `BETWEEN … AND '2026-03-31'` would drop.",
    ],
    codex: ["sargable", "explain"],
    tables: ["shop_orders"],
  },
  {
    id: "c15-composite",
    title: "The Index With the Right Order",
    taunt: "One index on the user, and I still sort every click you own. Column order is everything.",
    task: "The table `events(id, user_id, kind, ts)` has 40 000 rows and only a primary key. The feed screen shows the **20 most recent `'click'` events of user 77**: return `id` and `ts`, newest first. Create the index that lets PostgreSQL answer this by walking the index in order, then write the query. The plan must have **no `Sort` and no `Seq Scan`**.",
    setup:
      "CREATE TABLE events AS SELECT g AS id, (g * 7919) % 200 AS user_id, (ARRAY['click','view','buy','scroll','share'])[1 + (g / 7) % 5] AS kind, TIMESTAMP '2026-01-01 00:00:00' + (g || ' minutes')::interval AS ts FROM generate_series(1, 40000) g;\nALTER TABLE events ADD PRIMARY KEY (id);",
    solution: same(
      "CREATE INDEX events_user_kind_ts ON events (user_id, kind, ts);\nSELECT id, ts FROM events WHERE user_id = 77 AND kind = 'click' ORDER BY ts DESC FETCH FIRST 20 ROWS ONLY",
    ),
    ordered: true,
    plan: {
      why: "Rows come back in the right order only if the index is built in the order the query filters and sorts: equality columns first, the sort column last.",
      forbid: [{ node: SEQ_SCAN, relation: "events" }, { node: ["Sort"] }],
      require: [{ node: INDEX_SCANS, relation: "events" }],
    },
    hints: [
      "An index on `(user_id)` finds the user's rows but they come out unsorted, so the database still sorts them for `ORDER BY ts DESC`.",
      "Put the columns you test with `=` first, then the column you sort by. Inside one `(user_id, kind)` group the index is already ordered by `ts`, so the newest 20 are the last 20 entries.",
      "CREATE INDEX … ON events (user_id, kind, ts); then SELECT id, ts … WHERE user_id = 77 AND kind = 'click' ORDER BY ts DESC FETCH FIRST 20 ROWS ONLY.",
    ],
    codex: ["composite-index", "explain"],
    tables: ["events"],
  },
  {
    id: "c15-expression",
    title: "Case-Blind Lookup",
    taunt: "LOWER() on every email, every login. My index only knows the original spelling.",
    task: "The table `users(id, email)` has 30 000 rows and only a primary key. Emails are stored in mixed case (`User77@Example.com`) and logins must match **case-insensitively**. Find the `id` and `email` of the account whose lower-cased email is `user77@example.com`, sorted by `id`. Make the lookup an **index scan**, not a full table read.",
    setup:
      "CREATE TABLE users AS SELECT g AS id, 'User' || g || '@Example.com' AS email FROM generate_series(1, 30000) g;\nALTER TABLE users ADD PRIMARY KEY (id);",
    hidden: "INSERT INTO users VALUES (30001, 'uSeR77@example.com');",
    solution: same(
      "CREATE INDEX users_email_lower ON users (LOWER(email));\nSELECT id, email FROM users WHERE LOWER(email) = 'user77@example.com' ORDER BY id",
    ),
    ordered: true,
    plan: {
      why: "An ordinary index on `email` stores the original spelling, so it cannot answer a question about `LOWER(email)`.",
      forbid: [{ node: SEQ_SCAN, relation: "users" }],
      require: [{ node: INDEX_SCANS, relation: "users" }],
    },
    hints: [
      "You may not want to change the query: the application already searches on `LOWER(email)`. Change what the index stores instead.",
      "An index can be built on an expression. The query's expression and the index's expression must be written the same way.",
      "CREATE INDEX users_email_lower ON users (LOWER(email)); then SELECT id, email FROM users WHERE LOWER(email) = 'user77@example.com'. Oracle calls this a function-based index and uses the same syntax.",
    ],
    codex: ["expression-index", "explain"],
    tables: ["users"],
  },
  {
    id: "c15-either-side",
    title: "Either Side of the OR",
    taunt: "Assigned to her, or reported by her. One OR, two columns, and I scan everything.",
    task: "The table `tickets(id, assignee, reporter)` has 30 000 rows and only a primary key. List the `id` of every ticket where person **7** is the `assignee` **or** the `reporter`, sorted by `id`. Add whatever indexes make this a read of a few rows: no `Seq Scan` on `tickets`, and a total plan cost of at most 200.",
    setup:
      "CREATE TABLE tickets AS SELECT g AS id, (g * 7919) % 1500 AS assignee, (g * 4001) % 1500 AS reporter FROM generate_series(1, 30000) g;\nALTER TABLE tickets ADD PRIMARY KEY (id);",
    hidden: "INSERT INTO tickets VALUES (30001, 7, 7), (30002, 8, 7), (30003, 7, 9);",
    solution: same(
      "CREATE INDEX tickets_assignee ON tickets (assignee);\nCREATE INDEX tickets_reporter ON tickets (reporter);\nSELECT id FROM tickets WHERE assignee = 7 OR reporter = 7 ORDER BY id",
    ),
    ordered: true,
    plan: {
      why: "One OR across two columns needs an index that can seek on each side. An index that starts with only one of the columns can seek to that one, but must read the whole index to find the other.",
      forbid: [{ node: SEQ_SCAN, relation: "tickets" }],
      require: [{ node: INDEX_SCANS, relation: "tickets" }],
      maxCost: 200,
    },
    hints: [
      "An index on `(assignee, reporter)` is sorted by assignee first. It can seek straight to an assignee, but a search on reporter alone has no starting point, so the database reads the whole index.",
      "Give each side of the OR its own index. PostgreSQL can combine two index results with a `BitmapOr`; the same effect can be written as two queries joined with UNION.",
      "CREATE INDEX on (assignee); CREATE INDEX on (reporter); then SELECT id FROM tickets WHERE assignee = 7 OR reporter = 7 ORDER BY id.",
    ],
    codex: ["or-and-indexes", "explain"],
    tables: ["tickets"],
  },
  {
    id: "c15-keyset",
    title: "The Page That Skips Nothing",
    taunt: "Page 7 000, and I count 20 000 rows to throw away first. OFFSET is a treadmill.",
    task: "The table `feed(id, ts)` has 30 000 posts and an index `(ts DESC, id DESC)`. The app shows 20 posts per page, newest first (`ts` descending, then `id` descending), and the last post on the previous page was **`id = 10001` with `ts = 2026-01-03 07:33:00`**. Return the `id` and `ts` of the **next 20 posts**, in that order, without using `OFFSET`. (Several posts share a `ts`, so a plain `ts <` test would skip some.) The plan must stay cheap: total cost at most 100.",
    setup:
      "CREATE TABLE feed AS SELECT g AS id, TIMESTAMP '2026-01-01 00:00:00' + ((g / 3) || ' minutes')::interval AS ts FROM generate_series(1, 30000) g;\nALTER TABLE feed ADD PRIMARY KEY (id);\nCREATE INDEX feed_ts_id ON feed (ts DESC, id DESC);",
    hidden: "INSERT INTO feed VALUES (30001, TIMESTAMP '2026-01-03 07:33:00'), (30002, TIMESTAMP '2026-01-03 07:33:00'), (9000, TIMESTAMP '2026-01-03 07:33:00') ON CONFLICT DO NOTHING;",
    solution: same(
      "SELECT id, ts FROM feed WHERE ts < TIMESTAMP '2026-01-03 07:33:00' OR (ts = TIMESTAMP '2026-01-03 07:33:00' AND id < 10001) ORDER BY ts DESC, id DESC FETCH FIRST 20 ROWS ONLY",
    ),
    ordered: true,
    plan: {
      why: "OFFSET makes the database walk past every skipped row before it returns anything, so page N costs N pages of work. A keyset (seek) condition starts exactly after the last row you saw.",
      forbid: [{ node: SEQ_SCAN, relation: "feed" }, { node: ["Sort"] }],
      maxCost: 100,
    },
    hints: [
      "OFFSET 20000 reads and discards 20 000 index entries, and the cost grows with every page. Instead, remember the last row you saw and ask for rows after it.",
      "'After (ts, id)' in the order ts DESC, id DESC means: `ts` is older, or `ts` is the same and `id` is smaller. Write both halves. (PostgreSQL also accepts the row comparison `(ts, id) < (…, …)`, Oracle does not.)",
      "WHERE ts < TIMESTAMP '2026-01-03 07:33:00' OR (ts = TIMESTAMP '2026-01-03 07:33:00' AND id < 10001) ORDER BY ts DESC, id DESC FETCH FIRST 20 ROWS ONLY.",
    ],
    codex: ["keyset-pagination", "explain"],
    tables: ["feed"],
  },
];

/** Wrong answers: each returns the right rows (or close) but earns a bad plan, so the plan grader is what stops it. */
export const TUNING_NAIVE: Record<string, string> = {
  "c15-sargable":
    "SELECT id FROM shop_orders WHERE EXTRACT(YEAR FROM created_at) = 2026 AND EXTRACT(MONTH FROM created_at) = 3 ORDER BY id",
  "c15-composite":
    "CREATE INDEX events_user ON events (user_id);\nSELECT id, ts FROM events WHERE user_id = 77 AND kind = 'click' ORDER BY ts DESC FETCH FIRST 20 ROWS ONLY",
  "c15-expression":
    "CREATE INDEX users_email ON users (email);\nSELECT id, email FROM users WHERE LOWER(email) = 'user77@example.com' ORDER BY id",
  "c15-either-side":
    "CREATE INDEX tickets_both ON tickets (assignee, reporter);\nSELECT id FROM tickets WHERE assignee = 7 OR reporter = 7 ORDER BY id",
  "c15-keyset":
    "SELECT id, ts FROM feed ORDER BY ts DESC, id DESC OFFSET 20000 LIMIT 20",
};

export const CHAPTERS_15: Chapter[] = [
  {
    n: 15,
    boss: "costarab",
    bossName: "COSTARAB",
    bossTitle: "Scarab of the Cost Ledger",
    title: "The Cost Works",
    topics: ["EXPLAIN plans", "Sargable predicates", "Composite index order", "Expression indexes", "OR and indexes", "Keyset pagination"],
    intro:
      "Deep in the amber foundry a bronze scarab keeps a ledger of what every query costs, and it carries the plan on its shell. COSTARAB does not care what your query returns. It reads how the answer was found. Right rows by a slow road will not pass: shape the predicate, build the index, and show it a cheaper plan.",
    defeat: "COSTARAB folds its mandibles and the ledger on its shell goes quiet. You can read a plan, spot the sequential scan that should not be there, and make the planner take the short road.",
    color: "#f59e0b",
    missions: TUNING_MISSIONS,
  },
];
