import type { Chapter, Mission } from "../types";

const same = (sql: string) => ({ postgres: sql, oracle: sql });

/**
 * Chapter 16, "Writes, integrity and transactions in SQL" (missions only; wired in by J4c).
 * Most missions end with a SELECT that shows the state the write left behind, so the grader compares real rows
 * and replays the player's script on hidden data. Two (the partial unique index, the deferred swap) are graded on
 * the catalog or the data afterwards. Oracle forms are run through the repo's transpiler on PGlite, not on Oracle.
 */
export const WRITES_MISSIONS: Mission[] = [
  {
    id: "c16-upsert",
    title: "Insert or Add",
    taunt: "A new page, a known page: your counter cannot tell them apart, and I slip a duplicate key past it.",
    task: "`page_views(page, views)` has `page` as its primary key and holds `home` = 10 and `docs` = 4. Today's batch is `home` +3, `docs` +1 and a brand-new page `blog` +2. In **one statement** add the batch: existing pages get their `views` **increased** by the batch amount, new pages are inserted. Then `SELECT page, views FROM page_views ORDER BY page`.",
    setup: "CREATE TABLE page_views (page VARCHAR(20) PRIMARY KEY, views INTEGER NOT NULL);\nINSERT INTO page_views VALUES ('home', 10), ('docs', 4);",
    hidden: "INSERT INTO page_views VALUES ('blog', 5), ('pricing', 7);",
    solution: {
      postgres:
        "INSERT INTO page_views (page, views) VALUES ('home', 3), ('docs', 1), ('blog', 2)\nON CONFLICT (page) DO UPDATE SET views = page_views.views + EXCLUDED.views;\nSELECT page, views FROM page_views ORDER BY page",
      oracle:
        "MERGE INTO page_views p\nUSING (SELECT 'home' AS page, 3 AS views FROM dual UNION ALL SELECT 'docs', 1 FROM dual UNION ALL SELECT 'blog', 2 FROM dual) s\nON (p.page = s.page)\nWHEN MATCHED THEN UPDATE SET p.views = p.views + s.views\nWHEN NOT MATCHED THEN INSERT (page, views) VALUES (s.page, s.views);\nSELECT page, views FROM page_views ORDER BY page",
    },
    ordered: true,
    hints: [
      "A plain INSERT of `home` hits the primary key and the whole statement fails. You need a rule for 'this key already exists'.",
      "PostgreSQL: `INSERT … ON CONFLICT (page) DO UPDATE SET …`. Inside the SET, the stored row is the table name and the proposed row is `EXCLUDED`. Oracle: `MERGE INTO … USING … ON (…) WHEN MATCHED … WHEN NOT MATCHED …`.",
      "ON CONFLICT (page) DO UPDATE SET views = page_views.views + EXCLUDED.views. `DO NOTHING` would keep the old counts, and `SET views = EXCLUDED.views` would overwrite them instead of adding.",
    ],
    codex: ["merge", "upsert-counter"],
    tables: ["page_views"],
  },
  {
    id: "c16-archive",
    title: "Move, Do Not Copy",
    taunt: "Copy closed tickets to the archive, delete them later, I said. Later never comes, and nobody can tell which copy is real.",
    task: "`support_tickets(id, status)` holds open and closed tickets, and `ticket_archive(id, status)` is empty. **Move** every `closed` ticket into the archive: afterwards the archive has them and `support_tickets` does not. Finish with `SELECT 'live' AS place, id FROM support_tickets UNION ALL SELECT 'archive', id FROM ticket_archive ORDER BY 1, 2`.",
    setup:
      "CREATE TABLE support_tickets (id INTEGER PRIMARY KEY, status VARCHAR(10) NOT NULL);\nCREATE TABLE ticket_archive (id INTEGER PRIMARY KEY, status VARCHAR(10) NOT NULL);\nINSERT INTO support_tickets VALUES (1,'open'),(2,'closed'),(3,'open'),(4,'closed'),(5,'closed'),(6,'open');",
    hidden: "INSERT INTO support_tickets VALUES (7,'closed'),(8,'CLOSED'),(9,'open');",
    solution: {
      postgres:
        "WITH gone AS (DELETE FROM support_tickets WHERE status = 'closed' RETURNING id, status)\nINSERT INTO ticket_archive SELECT id, status FROM gone;\nSELECT 'live' AS place, id FROM support_tickets UNION ALL SELECT 'archive', id FROM ticket_archive ORDER BY 1, 2",
      oracle:
        "INSERT INTO ticket_archive SELECT id, status FROM support_tickets WHERE status = 'closed';\nDELETE FROM support_tickets WHERE status = 'closed';\nSELECT 'live' AS place, id FROM support_tickets UNION ALL SELECT 'archive', id FROM ticket_archive ORDER BY 1, 2",
    },
    ordered: true,
    hints: [
      "Copying alone leaves every closed ticket in two places. A move is an insert into the archive and a delete from the source that agree on exactly the same rows.",
      "PostgreSQL can do both in one statement: a `DELETE … RETURNING` inside a `WITH`, whose rows feed an `INSERT … SELECT`. Anywhere else, do the INSERT first, then the DELETE with the same WHERE.",
      "WITH gone AS (DELETE FROM support_tickets WHERE status = 'closed' RETURNING id, status) INSERT INTO ticket_archive SELECT id, status FROM gone. Oracle has no data-modifying WITH: INSERT … SELECT then DELETE, both inside one transaction.",
    ],
    codex: ["returning-cte"],
    tables: ["support_tickets", "ticket_archive"],
  },
  {
    id: "c16-update-join",
    title: "The Price Patch",
    taunt: "Patch the catalog from the supplier's file. Forget one WHERE and every item you did not mention loses its price.",
    task: "`catalog(sku, price)` has four items. `price_updates(sku, new_price)` lists new prices for **some** of them. Update `catalog` so every listed sku gets its `new_price` and every other sku keeps its price. Then `SELECT sku, price FROM catalog ORDER BY sku`.",
    setup:
      "CREATE TABLE catalog (sku VARCHAR(10) PRIMARY KEY, price NUMERIC(8,2) NOT NULL);\nCREATE TABLE price_updates (sku VARCHAR(10) PRIMARY KEY, new_price NUMERIC(8,2) NOT NULL);\nINSERT INTO catalog VALUES ('A1', 10), ('B2', 20), ('C3', 30), ('D4', 40);\nINSERT INTO price_updates VALUES ('B2', 25), ('D4', 38), ('Z9', 99);",
    hidden: "INSERT INTO catalog VALUES ('E5', 50), ('F6', 60);\nINSERT INTO price_updates VALUES ('F6', 55);",
    solution: same(
      "UPDATE catalog SET price = (SELECT u.new_price FROM price_updates u WHERE u.sku = catalog.sku)\nWHERE EXISTS (SELECT 1 FROM price_updates u WHERE u.sku = catalog.sku);\nSELECT sku, price FROM catalog ORDER BY sku",
    ),
    ordered: true,
    hints: [
      "The price comes from another table, so the SET needs a lookup keyed on `sku`. Think about what the lookup returns for an item with no row in `price_updates`.",
      "A scalar subquery with no match yields NULL, and `price` is NOT NULL, so an unrestricted UPDATE would fail or wipe prices. Restrict which catalog rows are touched.",
      "UPDATE catalog SET price = (SELECT … WHERE u.sku = catalog.sku) WHERE EXISTS (SELECT 1 … WHERE u.sku = catalog.sku). PostgreSQL also has `UPDATE … FROM`, which joins implicitly; Oracle does not.",
    ],
    codex: ["update-join"],
    tables: ["catalog", "price_updates"],
  },
  {
    id: "c16-skip-locked",
    title: "Claim Without Collisions",
    taunt: "Ten workers, one queue, the same three jobs. You will run them all ten times.",
    task: "`jobs(id, priority, state, worker)` is a work queue. A worker named `w1` must **claim the 3 queued jobs with the highest `priority`** (ties by lowest `id`) by setting `state = 'running'` and `worker = 'w1'`, in a way that **several workers running the same statement at once would never claim the same row**, and would not wait on each other's locks. Then `SELECT id, state, worker FROM jobs ORDER BY id`.",
    setup:
      "CREATE TABLE jobs (id INTEGER PRIMARY KEY, priority INTEGER NOT NULL, state VARCHAR(10) NOT NULL, worker VARCHAR(10));\nINSERT INTO jobs VALUES (1,5,'queued',NULL),(2,9,'queued',NULL),(3,9,'done','w0'),(4,7,'queued',NULL),(5,9,'queued',NULL),(6,1,'queued',NULL);",
    hidden: "INSERT INTO jobs VALUES (7,9,'queued',NULL),(8,7,'running','w2');",
    solution: same(
      "UPDATE jobs SET state = 'running', worker = 'w1'\nWHERE id IN (SELECT id FROM jobs WHERE state = 'queued' ORDER BY priority DESC, id FETCH FIRST 3 ROWS ONLY FOR UPDATE SKIP LOCKED);\nSELECT id, state, worker FROM jobs ORDER BY id",
    ),
    ordered: true,
    hints: [
      "Two workers that read 'the top 3 queued jobs' and then update them will pick the same 3. The picking and the locking have to be one step.",
      "`SELECT … FOR UPDATE` locks the rows it returns; adding `SKIP LOCKED` makes a second worker silently step over rows another worker holds instead of waiting for them.",
      "UPDATE jobs SET state = 'running', worker = 'w1' WHERE id IN (SELECT id FROM jobs WHERE state = 'queued' ORDER BY priority DESC, id FETCH FIRST 3 ROWS ONLY FOR UPDATE SKIP LOCKED). Here you are the only session, so the rows are graded; the lock behaviour is the point of the codex entry.",
    ],
    codex: ["skip-locked-queue", "locking"],
    tables: ["jobs"],
  },
  {
    id: "c16-partial-unique",
    title: "Gone, But Not Forgotten",
    taunt: "Ann deleted her account, so her address is free. Your unique index says it is not.",
    task: "`members(id, email, deleted_at)` uses soft deletes: a deleted member keeps their row with `deleted_at` set. Ann (id 1, `ann@example.com`) was deleted, and she wants to register again. **Live** members must have unique emails, but deleted rows must not block a new one. Create a **unique** index `members_live_email` that enforces exactly that, then insert member 4 with `ann@example.com` (`deleted_at` NULL).",
    setup:
      "CREATE TABLE members (id INTEGER PRIMARY KEY, email VARCHAR(40) NOT NULL, deleted_at TIMESTAMP);\nINSERT INTO members VALUES (1, 'ann@example.com', TIMESTAMP '2026-02-01 10:00:00'), (2, 'bo@example.com', NULL), (3, 'cy@example.com', NULL);",
    check:
      "SELECT (SELECT COUNT(*) FROM members WHERE email = 'ann@example.com') AS ann_rows, (SELECT COUNT(*) FROM members WHERE email = 'ann@example.com' AND deleted_at IS NULL) AS ann_live, (SELECT COUNT(*) FROM pg_indexes WHERE tablename = 'members' AND indexname = 'members_live_email' AND indexdef LIKE 'CREATE UNIQUE%') AS live_unique_index",
    solution: {
      postgres:
        "CREATE UNIQUE INDEX members_live_email ON members (email) WHERE deleted_at IS NULL;\nINSERT INTO members VALUES (4, 'ann@example.com', NULL)",
      oracle:
        "CREATE UNIQUE INDEX members_live_email ON members (NULLIF(email, CASE WHEN deleted_at IS NULL THEN NULL ELSE email END));\nINSERT INTO members VALUES (4, 'ann@example.com', NULL)",
    },
    hints: [
      "A plain `UNIQUE (email)` also counts the deleted row, so inserting Ann again fails. The rule applies only to rows that are still live.",
      "PostgreSQL has partial indexes: add a `WHERE` to the index, and only rows that satisfy it are indexed and checked. Oracle has no partial index, but a unique index ignores entries that are entirely NULL, so index an expression that is NULL for deleted rows.",
      "CREATE UNIQUE INDEX members_live_email ON members (email) WHERE deleted_at IS NULL. Oracle form: ON members (NULLIF(email, CASE WHEN deleted_at IS NULL THEN NULL ELSE email END)), which is NULL for deleted rows. It was run on PGlite only, not on Oracle.",
    ],
    codex: ["partial-unique-index"],
    tables: ["members"],
  },
  {
    id: "c16-deferred-swap",
    title: "The Seat Swap",
    taunt: "Two guests, two seats, one swap. Mid-flight, both of them are sitting in the same chair, and I check.",
    task: "`seats(guest, seat_no)` has `seat_no` under a UNIQUE constraint named `seats_seat_no_key` (not deferrable), and guests `ann` (seat 1) and `bo` (seat 2) want to **swap seats** in one statement. As it stands that fails mid-statement. Make the constraint `DEFERRABLE INITIALLY DEFERRED` (drop and re-add it with the same name), swap the two seats with a single `UPDATE`, and finish with `SELECT guest, seat_no FROM seats ORDER BY guest`.",
    setup:
      "CREATE TABLE seats (guest VARCHAR(10) PRIMARY KEY, seat_no INTEGER NOT NULL, CONSTRAINT seats_seat_no_key UNIQUE (seat_no));\nINSERT INTO seats VALUES ('ann', 1), ('bo', 2), ('cy', 3);",
    hidden: "INSERT INTO seats VALUES ('di', 4);",
    solution: same(
      "ALTER TABLE seats DROP CONSTRAINT seats_seat_no_key;\nALTER TABLE seats ADD CONSTRAINT seats_seat_no_key UNIQUE (seat_no) DEFERRABLE INITIALLY DEFERRED;\nUPDATE seats SET seat_no = CASE seat_no WHEN 1 THEN 2 WHEN 2 THEN 1 END WHERE seat_no IN (1, 2);\nSELECT guest, seat_no FROM seats ORDER BY guest",
    ),
    ordered: true,
    hints: [
      "PostgreSQL checks an ordinary UNIQUE constraint row by row as the UPDATE runs, so the first row moved collides with the second. A constraint can be told to wait until later to check.",
      "`DEFERRABLE INITIALLY DEFERRED` postpones the check to the end of the transaction. PostgreSQL cannot change an existing UNIQUE constraint into a deferrable one, so drop it and add it again.",
      "ALTER TABLE seats DROP CONSTRAINT seats_seat_no_key; ALTER TABLE seats ADD CONSTRAINT seats_seat_no_key UNIQUE (seat_no) DEFERRABLE INITIALLY DEFERRED; then one UPDATE with a CASE that maps 1 to 2 and 2 to 1.",
    ],
    codex: ["deferrable-constraints", "constraints"],
    tables: ["seats"],
  },
];

/** Wrong answers: each runs, or fails to run, and must not be graded correct. */
export const WRITES_NAIVE: Record<string, string> = {
  "c16-upsert":
    "INSERT INTO page_views (page, views) VALUES ('home', 3), ('docs', 1), ('blog', 2) ON CONFLICT (page) DO NOTHING;\nSELECT page, views FROM page_views ORDER BY page",
  "c16-archive":
    "INSERT INTO ticket_archive SELECT id, status FROM support_tickets WHERE status = 'closed';\nSELECT 'live' AS place, id FROM support_tickets UNION ALL SELECT 'archive', id FROM ticket_archive ORDER BY 1, 2",
  "c16-update-join":
    "UPDATE catalog SET price = COALESCE((SELECT u.new_price FROM price_updates u WHERE u.sku = catalog.sku), 0);\nSELECT sku, price FROM catalog ORDER BY sku",
  "c16-skip-locked":
    "UPDATE jobs SET state = 'running', worker = 'w1' WHERE id IN (SELECT id FROM jobs WHERE state = 'queued' ORDER BY id FETCH FIRST 3 ROWS ONLY);\nSELECT id, state, worker FROM jobs ORDER BY id",
  "c16-partial-unique":
    "CREATE UNIQUE INDEX members_live_email ON members (email);\nINSERT INTO members VALUES (4, 'ann@example.com', NULL)",
  "c16-deferred-swap":
    "UPDATE seats SET seat_no = CASE seat_no WHEN 1 THEN 2 WHEN 2 THEN 1 END WHERE seat_no IN (1, 2);\nSELECT guest, seat_no FROM seats ORDER BY guest",
};

export const CHAPTERS_16: Chapter[] = [
  {
    n: 16,
    boss: "ledgeroth",
    bossName: "LEDGEROTH",
    bossTitle: "The Ledger That Never Forgets",
    title: "The Ledger Hall",
    topics: ["Upsert", "RETURNING", "UPDATE from another table", "SKIP LOCKED queues", "Partial unique indexes", "Deferrable constraints"],
    intro:
      "In the violet archive a walking ledger stamps every change into its pages and never lets one go missing. LEDGEROTH does not tolerate a double entry, a half-moved row or two workers grabbing the same job. Write safely: add instead of overwrite, move instead of copy, and keep the rules true when the statement ends.",
    defeat: "LEDGEROTH closes its cover, its stamp resting on a clean page. You can upsert, move rows atomically, patch one table from another and keep integrity rules honest while data changes.",
    color: "#c06ad0",
    missions: WRITES_MISSIONS,
  },
];
