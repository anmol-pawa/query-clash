import type { Mission } from "../types";
import { INDEX_SCANS, SEQ_SCAN } from "@/lib/db/planRules";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * The Performance Lab (`/tune`). Every ticket starts from a query that already returns the right rows but reads
 * far too much. It is graded on the rows, then on the plan and on the work PostgreSQL actually did
 * (`EXPLAIN (ANALYZE, BUFFERS)`, see `rowsExamined`). The Oracle forms are checked for the same rows; the work is
 * always measured on PostgreSQL, because no Oracle database runs here.
 */
export const LAB_MISSIONS: Mission[] = [
  {
    id: "lab-cast",
    title: "The Cast That Reads Everything",
    taunt: "One account, thirty thousand conversions.",
    task: "`lab_accounts(id, account_no, owner)` holds 30 000 accounts. `account_no` is **text** (digits only, no leading zeros) and is indexed. The support screen looks up account **4242** and returns `id` and `owner`. Make it read only the row it needs.",
    setup:
      "CREATE TABLE lab_accounts (id int, account_no text, owner text);\nINSERT INTO lab_accounts SELECT g, g::text, 'client ' || g FROM generate_series(1, 30000) g;\nCREATE INDEX lab_accounts_no ON lab_accounts (account_no);",
    hidden: "INSERT INTO lab_accounts VALUES (30001, '42420', 'near miss'), (30002, '142', 'another');",
    starter: {
      postgres: "SELECT id, owner\nFROM lab_accounts\nWHERE CAST(account_no AS int) = 4242",
      oracle: "SELECT id, owner\nFROM lab_accounts\nWHERE TO_NUMBER(account_no) = 4242",
    },
    solution: same("SELECT id, owner FROM lab_accounts WHERE account_no = '4242'"),
    plan: {
      why: "Converting the column means converting every row before it can be compared.",
      require: [{ node: INDEX_SCANS, relation: "lab_accounts" }],
      forbid: [{ node: SEQ_SCAN, relation: "lab_accounts" }],
      maxExamined: 5,
      maxBuffers: 10,
    },
    hints: [
      "The index is sorted by the text in `account_no`, not by the number that text spells.",
      "Leave the column as it is and change the constant's type to match it.",
      "WHERE account_no = '4242'",
    ],
    codex: ["implicit-conversion", "sargable"],
    tables: ["lab_accounts"],
  },
  {
    id: "lab-exists",
    title: "Forty Thousand Rows for a Yes",
    taunt: "I asked if they had one big sale. You fetched them all.",
    task: "`lab_clients(id, name)` has 200 clients and `lab_sales(id, client_id, amount)` has 40 000 sales with **no index**. List `id` and `name` of every client with **at least one sale above 990**, ordered by `id`. Stop reading sales you do not need: you may create indexes.",
    setup:
      "CREATE TABLE lab_clients (id int PRIMARY KEY, name text);\nINSERT INTO lab_clients SELECT g, 'client ' || g FROM generate_series(1, 200) g;\nCREATE TABLE lab_sales (id int, client_id int, amount int, note text DEFAULT repeat('x', 120));\nINSERT INTO lab_sales SELECT g, 1 + g % 200, (g * 7919) % 1000 + 1 FROM generate_series(1, 40000) g;",
    hidden: "INSERT INTO lab_clients VALUES (201, 'no sales'), (202, 'exactly 990'), (203, 'two big');\nINSERT INTO lab_sales VALUES (40001, 202, 990), (40002, 203, 995), (40003, 203, 999);",
    starter: same("SELECT DISTINCT c.id, c.name\nFROM lab_clients c\nJOIN lab_sales s ON s.client_id = c.id\nWHERE s.amount > 990\nORDER BY c.id"),
    solution: same(
      "CREATE INDEX lab_sales_client_amount ON lab_sales (client_id, amount);\nSELECT c.id, c.name FROM lab_clients c WHERE EXISTS (SELECT 1 FROM lab_sales s WHERE s.client_id = c.id AND s.amount > 990) ORDER BY c.id",
    ),
    ordered: true,
    plan: {
      why: "The question is 'is there one?', yet the query reads every sale to answer it.",
      require: [{ node: INDEX_SCANS, relation: "lab_sales" }],
      forbid: [{ node: SEQ_SCAN, relation: "lab_sales" }],
      maxExamined: 700,
    },
    hints: [
      "A join plus `DISTINCT` builds every matching pair and then removes the duplicates.",
      "`EXISTS` may stop at the first match. It still needs a way to find a client's sales: index what you filter on.",
      "CREATE INDEX ON lab_sales (client_id, amount); then WHERE EXISTS (SELECT 1 FROM lab_sales s WHERE s.client_id = c.id AND s.amount > 990)",
    ],
    codex: ["exists", "composite-index"],
    tables: ["lab_clients", "lab_sales"],
  },
  {
    id: "lab-latest",
    title: "Latest Reading, Every Sensor",
    taunt: "Fifty answers. You numbered forty thousand rows to find them.",
    task: "`lab_sensors(id)` lists 50 sensors and `lab_readings(id, sensor_id, ts, value)` has 40 000 readings (every sensor has some, and `ts` never repeats within a sensor). Return `sensor_id`, `ts`, `value` of the **latest** reading of each sensor, ordered by `sensor_id`. Read about one reading per sensor.",
    setup:
      "CREATE TABLE lab_sensors (id int PRIMARY KEY);\nINSERT INTO lab_sensors SELECT g FROM generate_series(1, 50) g;\nCREATE TABLE lab_readings (id int, sensor_id int, ts int, value int, note text DEFAULT repeat('x', 120));\nINSERT INTO lab_readings SELECT g, 1 + g % 50, g, (g * 7919) % 500 FROM generate_series(1, 40000) g;",
    hidden: "INSERT INTO lab_sensors VALUES (51);\nINSERT INTO lab_readings VALUES (40001, 51, 5, 1), (40002, 1, 50000, -3), (40003, 2, 0, 999);",
    starter: same(
      "SELECT sensor_id, ts, value\nFROM (SELECT sensor_id, ts, value,\n             ROW_NUMBER() OVER (PARTITION BY sensor_id ORDER BY ts DESC) AS rn\n      FROM lab_readings) x\nWHERE rn = 1\nORDER BY sensor_id",
    ),
    solution: same(
      "CREATE INDEX lab_readings_latest ON lab_readings (sensor_id, ts DESC);\nSELECT s.id AS sensor_id, r.ts, r.value FROM lab_sensors s CROSS JOIN LATERAL (SELECT ts, value FROM lab_readings WHERE sensor_id = s.id ORDER BY ts DESC FETCH FIRST 1 ROW ONLY) r ORDER BY s.id",
    ),
    ordered: true,
    plan: {
      why: "A window function numbers every reading before the filter throws all but fifty away.",
      require: [{ node: INDEX_SCANS, relation: "lab_readings" }],
      forbid: [{ node: SEQ_SCAN, relation: "lab_readings" }],
      maxExamined: 150,
    },
    hints: [
      "Start from the 50 sensors, not from the 40 000 readings.",
      "For each sensor, one short walk down an index on `(sensor_id, ts DESC)` finds its newest reading. A `LATERAL` subquery can refer to the sensor on its left.",
      "CREATE INDEX ON lab_readings (sensor_id, ts DESC); then FROM lab_sensors s CROSS JOIN LATERAL (SELECT ts, value FROM lab_readings WHERE sensor_id = s.id ORDER BY ts DESC FETCH FIRST 1 ROW ONLY) r",
    ],
    codex: ["top-n-per-group", "composite-index"],
    tables: ["lab_sensors", "lab_readings"],
  },
  {
    id: "lab-queue",
    title: "The Queue Behind the Done Pile",
    taunt: "Ten jobs are waiting. You sorted every job that ever ran.",
    task: "`lab_jobs(id, status, created_at)` has 40 000 jobs; only 1 in 200 is `'pending'` and there is **no index**. Return `id` and `created_at` of the **10 oldest pending** jobs, oldest first (`created_at` never repeats). Create what the query needs so it reads only those ten.",
    setup:
      "CREATE TABLE lab_jobs (id int, status text, created_at int);\nINSERT INTO lab_jobs SELECT g, CASE WHEN g % 200 = 0 THEN 'pending' ELSE 'done' END, g FROM generate_series(1, 40000) g;",
    hidden: "INSERT INTO lab_jobs VALUES (40001, 'pending', 0), (40002, 'failed', -1), (40003, 'done', -2);",
    starter: same("SELECT id, created_at\nFROM lab_jobs\nWHERE status = 'pending'\nORDER BY created_at\nFETCH FIRST 10 ROWS ONLY"),
    solution: same(
      "CREATE INDEX lab_jobs_status_created ON lab_jobs (status, created_at);\nSELECT id, created_at FROM lab_jobs WHERE status = 'pending' ORDER BY created_at FETCH FIRST 10 ROWS ONLY",
    ),
    ordered: true,
    plan: {
      why: "With no useful index every job is read, and an index on the time alone still walks past all the finished ones.",
      require: [{ node: INDEX_SCANS, relation: "lab_jobs" }],
      forbid: [{ node: SEQ_SCAN, relation: "lab_jobs" }, { node: ["Sort"] }],
      maxExamined: 10,
      maxBuffers: 20,
    },
    hints: [
      "The query itself is fine. What is missing is an index that already holds pending jobs in age order.",
      "Equality column first, then the sort column. PostgreSQL can also index only the pending rows (a partial index); Oracle has no `WHERE` clause on an index.",
      "CREATE INDEX ON lab_jobs (status, created_at), or in PostgreSQL: CREATE INDEX ON lab_jobs (created_at) WHERE status = 'pending'",
    ],
    codex: ["composite-index", "partial-unique-index"],
    tables: ["lab_jobs"],
  },
  {
    id: "lab-page",
    title: "One Page, All the Orders",
    taunt: "Twenty rows on screen. You added up two thousand customers to show them.",
    task: "`lab_buyers(id, name)` has 2 000 buyers and `lab_orders(id, buyer_id, total)` has 40 000 orders with **no index**. The admin screen's first page shows the **first 20 buyers by `id`** with `id`, `name` and their number of orders as `orders` (0 if none). Do work for those 20 buyers only.",
    setup:
      "CREATE TABLE lab_buyers (id int PRIMARY KEY, name text);\nINSERT INTO lab_buyers SELECT g, 'buyer ' || g FROM generate_series(1, 2000) g;\nCREATE TABLE lab_orders (id int, buyer_id int, total int, note text DEFAULT repeat('x', 120));\nINSERT INTO lab_orders SELECT g, 1 + g % 2000, g % 90 FROM generate_series(1, 40000) g;",
    hidden: "INSERT INTO lab_buyers VALUES (0, 'no orders yet');",
    starter: same(
      "WITH counts AS (\n  SELECT buyer_id, COUNT(*) AS orders FROM lab_orders GROUP BY buyer_id\n)\nSELECT b.id, b.name, COALESCE(c.orders, 0) AS orders\nFROM lab_buyers b\nLEFT JOIN counts c ON c.buyer_id = b.id\nORDER BY b.id\nFETCH FIRST 20 ROWS ONLY",
    ),
    solution: same(
      "CREATE INDEX lab_orders_buyer ON lab_orders (buyer_id);\nSELECT b.id, b.name, (SELECT COUNT(*) FROM lab_orders o WHERE o.buyer_id = b.id) AS orders FROM lab_buyers b ORDER BY b.id FETCH FIRST 20 ROWS ONLY",
    ),
    ordered: true,
    plan: {
      why: "Every order is grouped before the page limit throws 99% of the groups away.",
      require: [{ node: INDEX_SCANS, relation: "lab_orders" }],
      forbid: [{ node: SEQ_SCAN, relation: "lab_orders" }],
      maxExamined: 500,
    },
    hints: [
      "Pick the page first, then count orders for just those buyers.",
      "A correlated subquery in the `SELECT` list (or a `LATERAL` join) runs once per row of the page. It needs an index on `lab_orders (buyer_id)` to find each buyer's orders. (PostgreSQL can sometimes stop early with the original query once that index exists: check the plan.)",
      "CREATE INDEX ON lab_orders (buyer_id); then SELECT b.id, b.name, (SELECT COUNT(*) FROM lab_orders o WHERE o.buyer_id = b.id) AS orders FROM lab_buyers b ORDER BY b.id FETCH FIRST 20 ROWS ONLY",
    ],
    codex: ["correlated-subquery", "n-plus-one"],
    tables: ["lab_buyers", "lab_orders"],
  },
];
